import { z } from "zod";
import { body, route, STAFF } from "@/server/http";
import { createCampaign, overview } from "@/server/services/control";

export const GET = route(STAFF, async ({ user }) => ({ items: (await overview(user)).campaigns }));
export const POST = route(["institutional_operator"], async ({ user, req }) => {
  const b = await body(req, z.object({ name: z.string().min(3).max(120), program: z.enum(["mammografia", "cervicale", "giornata"]), district: z.string().nullish(), description: z.string().max(500).optional(), startsOn: z.string().date(), endsOn: z.string().date() }));
  return createCampaign(user, b);
});
