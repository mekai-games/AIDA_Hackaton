import { withAgent } from "@/server/db";
import { route, PERSONAL } from "@/server/http";
import { joinActivity } from "@/server/services/community";
import { subjectFrom } from "@/server/subject";

export const POST = route(PERSONAL, async (ctx) => {
  const subject = await subjectFrom(ctx, "supporto_richiedere");
  return withAgent("community", (q) => joinActivity(q, subject.citizenId, ctx.params.id, { id: ctx.user.id }));
});
