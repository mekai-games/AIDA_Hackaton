import { z } from "zod";
import { assistantMessage } from "@/server/agents/navigator";
import { body, route, PERSONAL } from "@/server/http";
import { subjectFrom } from "@/server/subject";

export const POST = route(PERSONAL, async (ctx) => {
  const b = await body(ctx.req, z.object({
    message: z.string().max(800).default(""),
    conversationId: z.string().uuid().nullish(),
    choice: z.object({ slotId: z.string().uuid(), appointmentId: z.string().uuid() }).nullish(),
  }));
  const subject = await subjectFrom(ctx);
  return assistantMessage(ctx.user, subject, { message: b.message, conversationId: b.conversationId, choice: b.choice ?? null });
});
