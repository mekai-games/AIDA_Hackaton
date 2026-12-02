import { route } from "@/server/http";
import { importCsv } from "@/server/services/control";

/** Caricamento CSV dal gestionale: nome;cognome;anno_nascita;distretto;cellulare;fisso;lingua */
export const POST = route(["institutional_operator"], async ({ user, params, req }) => importCsv(user, params.id, (await req.text()).slice(0, 200_000)));
