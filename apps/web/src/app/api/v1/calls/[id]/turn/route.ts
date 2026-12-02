import { z } from "zod";
import { callTurn } from "@/server/agents/voice";
import { body, route } from "@/server/http";

export const POST = route(["institutional_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ text: z.string().min(1).max(600) }));
  return callTurn(user, params.id, b.text);
});
