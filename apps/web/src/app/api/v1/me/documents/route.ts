import { route, PERSONAL } from "@/server/http";
import { listDocuments } from "@/server/services/personal";
import { subjectFrom } from "@/server/subject";

export const GET = route(PERSONAL, async (ctx) => ({ items: await listDocuments(ctx.user, await subjectFrom(ctx, "documenti")) }));
