import { route, STAFF } from "@/server/http";
import { listNuovi } from "@/server/services/nuovi";

/** Persone che hanno appena creato un account vuoto nell'app (solo demo). */
export const GET = route(STAFF, async ({ user }) => listNuovi(user));
