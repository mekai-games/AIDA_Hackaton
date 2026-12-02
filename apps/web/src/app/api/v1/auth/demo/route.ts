import { z } from "zod";
import { loginDemo } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

/** Accesso rapido con account sintetico (solo AIDA_DEMO_MODE). Non è una verifica d'identità. */
export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.object({ account: z.enum(["operatore", "associazione", "admin", "giulia", "luca"]) }));
  return loginDemo(b.account, req.headers.get("user-agent") ?? undefined);
});
