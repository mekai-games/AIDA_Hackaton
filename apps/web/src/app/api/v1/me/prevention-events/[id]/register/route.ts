import { z } from "zod";
import { body, PERSONAL, route } from "@/server/http";
import { registerEvent, unregisterEvent } from "@/server/services/prevention-events";
import { subjectFrom } from "@/server/subject";

/** Iscrizione a un evento. shareContact (facoltativo, default false): lascia nome e telefono all'organizzatore. */
export const POST = route(PERSONAL, async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const b = await body(ctx.req, z.object({ shareContact: z.boolean().optional() }));
  return registerEvent(ctx.user, id, await subjectFrom(ctx), b.shareContact ?? false);
});

export const DELETE = route(PERSONAL, async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  return unregisterEvent(ctx.user, id, await subjectFrom(ctx));
});
