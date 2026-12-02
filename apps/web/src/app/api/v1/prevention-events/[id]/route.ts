import { EventInput, EventStatus } from "@aida/contracts";
import { z } from "zod";
import { body, OPERATORS, PERSONAL, route } from "@/server/http";
import { getPreventionEvent, updatePreventionEvent } from "@/server/services/prevention-events";
import { subjectFrom } from "@/server/subject";

export const GET = route("any", async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const subject = PERSONAL.includes(ctx.user.role) ? await subjectFrom(ctx) : null;
  return getPreventionEvent(ctx.user, id, subject);
});

/** Modifica, pubblicazione o annullamento di un evento (solo l'organizzatore). */
export const PATCH = route(OPERATORS, async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const patch = await body(ctx.req, EventInput.partial().extend({ status: EventStatus.optional() }));
  return updatePreventionEvent(ctx.user, id, patch);
});
