import { z } from "zod";
import { decideProposal } from "@/server/agents/insight";
import { body, route } from "@/server/http";

export const POST = route(["institutional_operator", "administrator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ decision: z.enum(["approve", "reject"]) }));
  return decideProposal(user, params.id, b.decision);
});
