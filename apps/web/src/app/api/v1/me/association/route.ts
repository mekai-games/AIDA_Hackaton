import { route, PERSONAL } from "@/server/http";
import { associationView } from "@/server/services/personal";
import { subjectFrom } from "@/server/subject";

export const GET = route(PERSONAL, async (ctx) => associationView(ctx.user, await subjectFrom(ctx)));
