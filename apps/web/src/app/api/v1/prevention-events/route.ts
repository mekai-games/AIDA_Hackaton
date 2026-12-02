import { forbidden } from "@/server/errors";
import { OPERATORS, PERSONAL, route } from "@/server/http";
import { listPreventionEvents, TOPICS } from "@/server/services/prevention-events";
import { subjectFrom } from "@/server/subject";

/** Eventi di prevenzione disponibili. `?all=1` (solo enti e associazioni): anche bozze e annullati visibili all'organizzatore. */
export const GET = route("any", async (ctx) => {
  const all = ctx.url.searchParams.get("all") === "1";
  if (all && !OPERATORS.includes(ctx.user.role)) throw forbidden();
  const t = ctx.url.searchParams.get("topic");
  const subject = PERSONAL.includes(ctx.user.role) ? await subjectFrom(ctx) : null;
  return listPreventionEvents(ctx.user, { topic: t && TOPICS.includes(t) ? t : null, includeAll: all, subject });
});
