import "server-only";
import { EventEmitter } from "node:events";

/** Bus degli eventi in-process: alimenta SSE (Control Center, Live Operations, Agent Studio). */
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

const g = globalThis as unknown as { __aidaBus?: EventEmitter };
export const bus: EventEmitter = g.__aidaBus ?? (g.__aidaBus = new EventEmitter());
bus.setMaxListeners(200);

export function publishEvent(e: BusEvent) {
  bus.emit("event", e);
}
export function publishPulse(p: AgentPulse) {
  bus.emit("pulse", p);
}
