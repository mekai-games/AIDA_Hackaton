"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { StatoAida } from "@/components/aida/PresenzaAida";
import { api } from "./api";
import { useLive } from "./live";

export interface AidaNow {
  state: "riposo" | "comunicazione";
  sentence: string;
  since: string | null;
  callId: string | null;
  citizenId: string | null;
  lastAt: string | null;
  needsYou: number;
  recent: { id: number; type: string; text: string; at: string; citizenId: string | null; simulated: boolean }[];
  simulatedChannels: boolean;
}

interface Presence {
  now: AidaNow | null;
  /** Stato animato del logo: quello del server più i passaggi momentanei dedotti dagli eventi reali. */
  state: StatoAida;
  sentence: string;
  reload: () => void;
}

const Ctx = createContext<Presence | null>(null);
const COMPLETA = ["appointment.confirmed", "appointment.rescheduled", "appointment.completed", "support.requested", "category.approved", "fact.approved", "delegate.added"];

/** Cosa sta facendo Aida adesso: una sola fonte per barra laterale, Oggi e Dal vivo. */
export function PresenceProvider({ children, enabled = true }: { children: React.ReactNode; enabled?: boolean }) {
  const { onEvent, onPulse } = useLive();
  const [now, setNow] = useState<AidaNow | null>(null);
  const [flash, setFlash] = useState<StatoAida | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(() => {
    if (!enabled) return;
    api<AidaNow>("/control/presence").then(setNow).catch(() => {});
  }, [enabled]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const momentary = (s: StatoAida, ms: number) => {
      setFlash(s);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setFlash(null), ms);
    };
    const offE = onEvent((e) => {
      if (COMPLETA.includes(e.type)) momentary("completamento", 1800);
      else if (e.type === "call.turn") momentary("comunicazione", 2600);
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(reload, 400);
    });
    const offP = onPulse((p) => {
      if (p.status === "working") setFlash((f) => (f === "completamento" ? f : "elaborazione"));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setFlash(null), 1500);
    });
    return () => {
      offE();
      offP();
    };
  }, [onEvent, onPulse, reload]);

  const base: StatoAida = now?.state === "comunicazione" ? "comunicazione" : "riposo";
  const state = flash ?? base;
  const sentence = flash === "elaborazione" && base === "riposo" ? "Sta lavorando" : flash === "completamento" && base === "riposo" ? "Fatto" : now?.sentence ?? "In ascolto";
  return <Ctx.Provider value={{ now, state, sentence, reload }}>{children}</Ctx.Provider>;
}

export function usePresence() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePresence fuori da PresenceProvider");
  return c;
}
