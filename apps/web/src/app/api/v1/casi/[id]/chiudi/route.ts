import { z } from "zod";
import { body, route } from "@/server/http";
import { chiudiCaso } from "@/server/services/casi";

/** Chiude un caso con il suo esito (ente o associazione che lo segue). */
export const POST = route(["institutional_operator", "association_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ esito: z.string().trim().min(3).max(300) }));
  return chiudiCaso(user, params.id, b.esito);
});
