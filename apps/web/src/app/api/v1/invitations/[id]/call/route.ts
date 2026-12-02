import { z } from "zod";
import { startCall } from "@/server/agents/voice";
import { body, route } from "@/server/http";

/** Avvia la telefonata del Voice Agent (simulata: nessun fornitore di telefonia configurato). */
export const POST = route(["institutional_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ mode: z.enum(["interattiva", "copione"]).default("interattiva"), override: z.string().min(5).max(300).optional() }));
  return startCall(user, params.id, b);
});
