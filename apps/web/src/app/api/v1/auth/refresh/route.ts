import { z } from "zod";
import { refreshSession } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.object({ refreshToken: z.string().min(20) }));
  return refreshSession(b.refreshToken, req.headers.get("user-agent") ?? undefined);
});
