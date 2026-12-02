import { z } from "zod";
import { body, PERSONAL, route } from "@/server/http";
import { bookEvent } from "@/server/services/prevention-events";
import { subjectFrom } from "@/server/subject";

/** Prenota un orario di un evento. Richiede conferma esplicita (confirm: true); validazione del posto lato server. */
export const POST = route(PERSONAL, async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const b = await body(ctx.req, z.object({ slotId: z.string().uuid(), confirm: z.literal(true) }));
  return bookEvent(ctx.user, id, b.slotId, await subjectFrom(ctx));
});
