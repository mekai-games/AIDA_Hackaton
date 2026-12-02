import { route, PERSONAL } from "@/server/http";
import { today } from "@/server/services/personal";
import { subjectFrom } from "@/server/subject";

export const GET = route(PERSONAL, async (ctx) => today(ctx.user, await subjectFrom(ctx)));
