import { z } from "zod";
import { body, route, STAFF } from "@/server/http";
import { resolveIntervention } from "@/server/services/control";

export const POST = route(STAFF, async ({ user, params, req }) => {
  const b = await body(req, z.object({ resolution: z.string().min(2).max(300) }));
  return resolveIntervention(user, params.id, b.resolution);
});
