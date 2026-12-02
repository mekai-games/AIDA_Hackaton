import { z } from "zod";
import { PERSONAL, route } from "@/server/http";
import { getPreventionEvent } from "@/server/services/prevention-events";
import { subjectFrom } from "@/server/subject";

export const GET = route("any", async (ctx) => {
  const id = z.string().uuid().parse(ctx.params.id);
  const subject = PERSONAL.includes(ctx.user.role) ? await subjectFrom(ctx) : null;
  return getPreventionEvent(ctx.user, id, subject);
});
