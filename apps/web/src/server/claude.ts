import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "./env";

/**
 * Client Claude lato server (la chiave non lascia mai il backend).
 * Modello: claude-opus-5-5, con fallback lato server in caso di rifiuto (`fallbacks: "default"`).
 * Se la chiave manca o il servizio non risponde, ogni modulo usa un fallback deterministico dichiarato.
 */
let client: Anthropic | null = null;

export function claudeAvailable(): boolean {
  return env().claude.enabled;
}

export function claude(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: env().claude.apiKey, timeout: 60_000, maxRetries: 1 });
  return client;
}

export const MODEL = () => env().claude.model;
export const FALLBACK_BETA = "server-side-fallback-2026-07-01" as const;

export function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

export function describeClaudeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "chiave non valida";
  if (e instanceof Anthropic.RateLimitError) return "limite di richieste raggiunto";
  if (e instanceof Anthropic.BadRequestError) return `richiesta non valida: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "servizio non raggiungibile";
  if (e instanceof Anthropic.APIError) return `errore ${e.status}`;
  return String((e as Error)?.message ?? e);
}
