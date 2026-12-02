import { cookies } from "next/headers";
import { z } from "zod";
import { COOKIE, loginDemo, loginWithPassword, signAccess } from "@/server/auth";
import { body, publicRoute } from "@/server/http";

/** Sessione web del Control Center: cookie httpOnly, SameSite=Lax. */
export const POST = publicRoute(async ({ req }) => {
  const b = await body(req, z.union([z.object({ email: z.string().email(), password: z.string().min(1) }), z.object({ account: z.enum(["operatore", "associazione", "admin"]) })]));
  const t = "account" in b ? await loginDemo(b.account) : await loginWithPassword(b.email, b.password);
  if (!["institutional_operator", "association_operator", "administrator"].includes(t.user.role)) {
    return Response.json({ error: { code: "forbidden", message: "Il Control Center è riservato a enti e associazioni. I cittadini usano l'app Aida Personal." } }, { status: 403 });
  }
  const jar = await cookies();
  // Sessione di lavoro del gestionale: 12 ore (il token dell'app resta a 1 ora con rinnovo).
  const WEB_TTL = 12 * 60 * 60;
  jar.set(COOKIE, await signAccess(t.user, WEB_TTL), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: WEB_TTL });
  return { user: t.user };
});

export const DELETE = publicRoute(async () => {
  const jar = await cookies();
  jar.delete(COOKIE);
  return { ok: true };
});
