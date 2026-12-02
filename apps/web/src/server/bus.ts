import "server-only";
import { EventEmitter } from "node:events";
import { listenEvents } from "./db";

/**
 * Eventi in tempo reale: eventi di sistema e impulsi degli agenti.
 *
 * Chi produce un evento lo pubblica nel database (`pg_notify` dentro la stessa transazione, vedi events.ts):
 * PostgreSQL lo consegna solo dopo il commit, a ogni servizio in ascolto sul canale.
 * Questo modulo tiene una sola sottoscrizione per processo e la ridistribuisce agli stream SSE
 * (Control Center, Live Operations, Agent Studio).
 */
export interface BusEvent {
  id: number;
  type: string;
  summary: string;
  agents: string[];
  origin: "real" | "synthetic" | "simulated";
  actorKind: string;
  citizenId: string | null;
  invitationId: string | null;
  organizationId: string | null;
  associationId: string | null;
  correlationId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentPulse {
  kind: "agent";
  agent: string;
  status: "working" | "idle" | "error";
  task: string;
  from?: string;
  correlationId?: string | null;
  at: string;
}

/** Messaggio sul canale NOTIFY. */
export type Signal = { k: "event"; e: BusEvent } | { k: "pulse"; p: AgentPulse };

/** Limite del payload di NOTIFY in PostgreSQL: 8000 byte. */
const MAX_NOTIFY = 7500;

export function encodeSignal(s: Signal): string {
  let json = JSON.stringify(s);
  if (Buffer.byteLength(json) > MAX_NOTIFY && s.k === "event") {
    json = JSON.stringify({ k: "event", e: { ...s.e, payload: { truncated: true } } } satisfies Signal);
  }
  return json;
}

const g = globalThis as unknown as { __aidaBus?: EventEmitter; __aidaBusListening?: Promise<unknown> };
export const bus: EventEmitter = g.__aidaBus ?? (g.__aidaBus = new EventEmitter());
bus.setMaxListeners(200);

/** Avvia (una volta per processo) l'ascolto del canale degli eventi sul database. */
export function ensureListening() {
  g.__aidaBusListening ??= listenEvents((raw) => {
    try {
      const s = JSON.parse(raw) as Signal;
      if (s.k === "event") bus.emit("event", s.e);
      else if (s.k === "pulse") bus.emit("pulse", s.p);
    } catch (e) {
      console.error("[aida] evento non leggibile", e);
    }
  }).catch((e) => {
    g.__aidaBusListening = undefined;
    throw e;
  });
  return g.__aidaBusListening;
}
