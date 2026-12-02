import { resetDatabase } from "@/server/db";
import { route } from "@/server/http";

/** Ripristina i dati sintetici della demo (solo amministratore o operatore in modalità demo). */
export const POST = route(["administrator", "institutional_operator"], async () => {
  await resetDatabase();
  return { ok: true, message: "Dati dimostrativi ripristinati." };
});
