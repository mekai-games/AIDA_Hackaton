import "server-only";
import type { Ctx } from "./http";
import { resolveSubject } from "./services/personal";

/** Persona a cui si riferisce la richiesta: sé stessi o una persona assistita con delega attiva. */
export function subjectFrom(ctx: Ctx, scope?: string) {
  const requested = ctx.req.headers.get("x-aida-subject") || ctx.url.searchParams.get("subject");
  return resolveSubject(ctx.user, requested, scope);
}
