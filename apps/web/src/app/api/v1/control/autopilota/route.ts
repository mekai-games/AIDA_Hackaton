import { z } from "zod";
import { body, OPERATORS, route } from "@/server/http";
import { avviaAutopilota, impostaAutopilota, statoAutopilota } from "@/server/services/autopilota";

/** Aida al lavoro: stato del ciclo automatico dei contatti, e pausa o ripresa da parte dell'ente. */
export const GET = route(OPERATORS, async () => {
  avviaAutopilota();
  return statoAutopilota();
});
export const POST = route(["institutional_operator", "administrator"], async ({ user, req }) => {
  const b = await body(req, z.object({ attivo: z.boolean() }));
  return impostaAutopilota(user, b.attivo);
});
