import { z } from "zod";
import { body, STAFF, route } from "@/server/http";
import { generateSlots } from "@/server/services/prevention-events";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Genera i posti di un evento con posti (solo l'ente organizzatore). */
export const POST = route(STAFF, async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const g = await body(ctx.req, z.object({ days: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(60), from: hhmm, to: hhmm, durationMin: z.number().int().min(5).max(240) }));
  return generateSlots(ctx.user, id, g);
});
