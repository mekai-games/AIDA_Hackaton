import { withSystem } from "@/server/db";
import { publicRoute } from "@/server/http";

/** Gestionale simulato: riceve gli avvisi in uscita (confermato, spostato, disdetto…). Solo dati minimi. */
export const GET = publicRoute(async () => ({
  items: await withSystem((q) => q.all("select id, event_type, payload, created_at from integration_alerts order by created_at desc limit 50")),
}));
