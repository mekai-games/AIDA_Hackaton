import { route, PERSONAL } from "@/server/http";
import { calendarIcs } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user, params }) =>
  new Response(await calendarIcs(user, params.id), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": "attachment; filename=appuntamento-aida.ics" } }),
);
