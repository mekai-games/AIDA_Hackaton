import { route, PERSONAL } from "@/server/http";
import { listAppointments } from "@/server/services/personal";
import { subjectFrom } from "@/server/subject";

export const GET = route(PERSONAL, async (ctx) => ({ items: await listAppointments(ctx.user, await subjectFrom(ctx, "appuntamenti_vedere")) }));
