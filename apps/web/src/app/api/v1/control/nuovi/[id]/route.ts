import { route } from "@/server/http";
import { invitaNuovo } from "@/server/services/nuovi";

/** Invita allo screening una persona nuova dall'app: l'appuntamento arriva sull'app dal vivo (solo demo). */
export const POST = route(["institutional_operator"], async ({ user, params }) => invitaNuovo(user, params.id));
