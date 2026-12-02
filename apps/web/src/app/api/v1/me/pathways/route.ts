import { route, PERSONAL } from "@/server/http";
import { listPathways } from "@/server/services/personal";
import { subjectFrom } from "@/server/subject";

export const GET = route(PERSONAL, async (ctx) => ({ items: await listPathways(ctx.user, await subjectFrom(ctx, "appuntamenti_vedere")) }));
