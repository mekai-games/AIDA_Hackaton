import { z } from "zod";
import { body, OPERATORS, route } from "@/server/http";
import { avviaAutopilota } from "@/server/services/autopilota";
import { apriCasoVolontario, listaCasi } from "@/server/services/casi";

/** I casi che Aida passa alle persone: da affidare, da rivedere, particolari, affidati. */
export const GET = route(OPERATORS, async ({ user }) => {
  avviaAutopilota();
  return listaCasi(user);
});

/** Apre un caso per i volontari a partire da una persona (casi particolari). */
export const POST = route(["institutional_operator"], async ({ user, req }) => {
  const b = await body(req, z.object({ citizenId: z.string().uuid() }));
  return apriCasoVolontario(user, b.citizenId);
});
