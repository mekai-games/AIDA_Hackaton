import { z } from "zod";
import { loginWithPassword } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.object({ email: z.string().email(), password: z.string().min(1).max(200) }));
  return loginWithPassword(b.email, b.password, req.headers.get("user-agent") ?? undefined);
});
