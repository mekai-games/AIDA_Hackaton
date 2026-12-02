import { z } from "zod";
import { decideAction } from "@/server/agents/navigator";
import { body, route, PERSONAL } from "@/server/http";

/** Conferma esplicita (o annullamento) di un'azione proposta dall'assistente. */
export const POST = route(PERSONAL, async ({ user, params, req }) => {
  const b = await body(req, z.object({ decision: z.enum(["confirm", "cancel"]) }));
  return decideAction(user, params.id, b.decision);
});
