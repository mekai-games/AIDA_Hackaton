import { route, STAFF } from "@/server/http";
import { listAppointmentsControl } from "@/server/services/control";

export const GET = route(STAFF, async ({ user, url }) => listAppointmentsControl(user, { status: url.searchParams.get("status"), from: url.searchParams.get("from"), to: url.searchParams.get("to"), site: url.searchParams.get("site"), campaignId: url.searchParams.get("campaignId") }));
