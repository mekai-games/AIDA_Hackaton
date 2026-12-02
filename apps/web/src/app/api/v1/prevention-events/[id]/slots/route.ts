import { z } from "zod";
import { route } from "@/server/http";
import { eventSlots } from "@/server/services/prevention-events";

/** Orari liberi di un evento con posti, per un giorno (YYYY-MM-DD, ora di Roma). */
export const GET = route("any", async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(ctx.url.searchParams.get("day"));
  return { items: await eventSlots(ctx.user, id, day) };
});
