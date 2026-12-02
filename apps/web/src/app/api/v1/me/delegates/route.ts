import { z } from "zod";
import { body, route, PERSONAL } from "@/server/http";
import { addDelegate, profileView } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user }) => {
  const p = await profileView(user);
  return { items: p.delegates, assisting: p.assisting, scopes: p.delegateScopes };
});
export const POST = route(PERSONAL, async ({ user, req }) => {
  const b = await body(req, z.object({ name: z.string().min(2).max(80), phone: z.string().min(6).max(30), relation: z.string().max(40).optional(), scopes: z.array(z.string()).min(1).max(5), confirm: z.literal(true) }));
  return addDelegate(user, b);
});
