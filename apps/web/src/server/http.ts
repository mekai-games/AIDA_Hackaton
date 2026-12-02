import "server-only";
import { ZodError, type ZodType } from "zod";
import { type AppRole, authFromRequest, claimsFor, type SessionUser } from "./auth";
import type { Claims } from "./db";
import { AppError, badRequest, forbidden, unauthorized } from "./errors";

export interface Ctx {
  req: Request;
  user: SessionUser;
  claims: Claims;
  params: Record<string, string>;
  url: URL;
}

type Handler<T> = (ctx: Ctx) => Promise<T>;

export function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, { ...init, headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) } });
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) {
    return json({ error: { code: e.code, message: e.message, details: e.details ?? null } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return json({ error: { code: "validation_error", message: "Dati non validi.", details: e.issues } }, { status: 400 });
  }
  console.error("[aida] errore non gestito", e);
  return json({ error: { code: "internal_error", message: "Si è verificato un errore interno." } }, { status: 500 });
}

/**
 * Wrapper di ogni route API autenticata: verifica il token, il ruolo (controllo deterministico lato server)
 * e uniforma gli errori. Le autorizzazioni sui singoli dati sono poi garantite da RLS e Guardian.
 */
export function route<T>(roles: AppRole[] | "any", handler: Handler<T>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const user = await authFromRequest(req);
      if (!user) throw unauthorized();
      if (roles !== "any" && !roles.includes(user.role)) throw forbidden();
      const params = (await ctx?.params) ?? {};
      const out = await handler({ req, user, claims: claimsFor(user), params, url: new URL(req.url) });
      if (out instanceof Response) return out;
      return json(out ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Route pubbliche (link senza login, gestionale simulato): nessun utente, solo codice opaco. */
export function publicRoute<T>(handler: (ctx: { req: Request; params: Record<string, string>; url: URL }) => Promise<T>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const params = (await ctx?.params) ?? {};
      const out = await handler({ req, params, url: new URL(req.url) });
      if (out instanceof Response) return out;
      return json(out ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown = {};
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw badRequest("JSON non valido.");
  }
  return schema.parse(raw);
}

export const STAFF: AppRole[] = ["institutional_operator", "administrator"];
export const OPERATORS: AppRole[] = ["institutional_operator", "administrator", "association_operator"];
export const PERSONAL: AppRole[] = ["citizen", "authorized_delegate"];
