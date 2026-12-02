import { z } from "zod";
import { body, route } from "@/server/http";
import { decideFact } from "@/server/services/control";

export const POST = route(["institutional_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ decision: z.enum(["approve", "reject"]) }));
  return decideFact(user, params.id, b.decision);
});
