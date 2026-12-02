import { route, STAFF } from "@/server/http";
import { presence } from "@/server/services/control";

/** Stato di Aida in questo momento (per la barra laterale e "Dal vivo"). */
export const GET = route(STAFF, async ({ user }) => presence(user));
