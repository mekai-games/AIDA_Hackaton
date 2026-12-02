import { z } from "zod";
import { revokeRefresh } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.object({ refreshToken: z.string().min(20) }));
  await revokeRefresh(b.refreshToken);
  return { ok: true };
});
