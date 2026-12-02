import { z } from "zod";
import { body, route, STAFF } from "@/server/http";
import { overview, setCampaignStatus } from "@/server/services/control";

export const GET = route(STAFF, async ({ user, params }) => overview(user, params.id));
export const PATCH = route(["institutional_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ status: z.enum(["draft", "active", "closed"]) }));
  return setCampaignStatus(user, params.id, b.status);
});
