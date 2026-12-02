import { z } from "zod";
import { body, route } from "@/server/http";
import { affidaCaso } from "@/server/services/casi";

/** Conferma il volontario proposto da Aida (o un altro scelto dall'operatore). */
export const POST = route(["institutional_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ volunteerId: z.string().uuid().optional() }));
  return affidaCaso(user, params.id, b.volunteerId ?? null);
});
