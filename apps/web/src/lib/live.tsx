"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export interface LiveEvent {
  id: number;
  type: string;
  summary: string;
  agents: string[];
  origin: "real" | "synthetic" | "simulated";
  actorKind: string;
  citizenId: string | null;
  invitationId: string | null;
  correlationId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}
export interface LivePulse {
  kind: "agent";
  agent: string;
  status: "working" | "idle" | "error";
  task: string;
  from?: string;
  correlationId?: string | null;
  at: string;
}

type Listener = (e: LiveEvent) => void;
type PulseListener = (p: LivePulse) => void;
const Ctx = createContext<{ connected: boolean; onEvent: (fn: Listener) => () => void; onPulse: (fn: PulseListener) => () => void; lastEvent: LiveEvent | null } | null>(null);

/** Un'unica connessione Server-Sent Events condivisa da tutte le schermate del Control Center. */
export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLast] = useState<LiveEvent | null>(null);
  const listeners = useRef(new Set<Listener>());
  const pulses = useRef(new Set<PulseListener>());
  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    // Ultimo evento ricevuto: alla riconnessione il server rimanda quelli persi nel frattempo.
    let lastId = 0;
    const open = () => {
      es = new EventSource(lastId ? `/api/v1/events/stream?after=${lastId}` : "/api/v1/events/stream");
      es.addEventListener("ready", () => setConnected(true));
      es.addEventListener("event", (m) => {
        const e = JSON.parse((m as MessageEvent).data) as LiveEvent;
        if (typeof e.id === "number" && e.id > lastId) lastId = e.id;
        setLast(e);
        listeners.current.forEach((fn) => fn(e));
      });
      es.addEventListener("pulse", (m) => {
        const p = JSON.parse((m as MessageEvent).data) as LivePulse;
        pulses.current.forEach((fn) => fn(p));
      });
      es.onerror = () => {
        setConnected(false);
        es?.close();
        retry = setTimeout(open, lastId ? 500 : 2500);
      };
    };
    open();
    return () => {
      clearTimeout(retry);
      es?.close();
    };
  }, []);
  const onEvent = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => void listeners.current.delete(fn);
  }, []);
  const onPulse = useCallback((fn: PulseListener) => {
    pulses.current.add(fn);
    return () => void pulses.current.delete(fn);
  }, []);
  return <Ctx.Provider value={{ connected, onEvent, onPulse, lastEvent }}>{children}</Ctx.Provider>;
}

export function useLive() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLive fuori da LiveProvider");
  return c;
}

/** Ricarica i dati quando arriva un evento pertinente (con piccolo ritardo per raggruppare raffiche). */
export function useLiveRefresh(reload: (silent?: boolean) => void, filter?: (e: LiveEvent) => boolean, delay = 350) {
  const { onEvent } = useLive();
  const reloadRef = useRef(reload);
  const filterRef = useRef(filter);
  useEffect(() => {
    reloadRef.current = reload;
    filterRef.current = filter;
  });
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = onEvent((e) => {
      if (filterRef.current && !filterRef.current(e)) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => reloadRef.current(true), delay);
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, [onEvent, delay]);
}
