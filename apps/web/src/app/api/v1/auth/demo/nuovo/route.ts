import { z } from "zod";
import { createDemoCitizen } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

const nome = z
  .string()
  .trim()
  .max(40)
  .regex(/^[\p{L}][\p{L}' -]*$/u, "Usa solo lettere");

/** Account dimostrativo nuovo e vuoto con il nome scelto sul momento (solo AIDA_DEMO_MODE). */
export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.object({ firstName: nome.min(1), lastName: z.union([nome, z.literal("")]).optional() }));
  return createDemoCitizen(b.firstName, b.lastName ?? "", req.headers.get("user-agent") ?? undefined);
});
