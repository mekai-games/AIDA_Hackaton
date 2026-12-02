import { claimsFor } from "@/server/auth";
import { withUser } from "@/server/db";
import { route, STAFF } from "@/server/http";

export const GET = route(STAFF, async ({ user }) => ({
  note: "SMS simulati: nessun fornitore configurato, nessun messaggio è stato inviato davvero.",
  items: await withUser(claimsFor(user), (q) => q.all("select id, to_label, body, link, status, created_at from outbound_messages order by created_at desc limit 50")),
}));
