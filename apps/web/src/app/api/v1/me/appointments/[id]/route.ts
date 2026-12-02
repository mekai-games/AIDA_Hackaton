import { route, PERSONAL } from "@/server/http";
import { getAppointment } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user, params }) => ({ appointment: (await getAppointment(user, params.id)).appt }));
