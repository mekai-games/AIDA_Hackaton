import { z } from "zod";
import { withAgent } from "@/server/db";
import { body, route, PERSONAL } from "@/server/http";
import { associationView } from "@/server/services/personal";
import { createSupportRequest } from "@/server/services/community";
import { subjectFrom } from "@/server/subject";
import { getAppointment } from "@/server/services/personal";

export const GET = route(PERSONAL, async (ctx) => ({ items: (await associationView(ctx.user, await subjectFrom(ctx))).requests }));

export const POST = route(PERSONAL, async (ctx) => {
  const b = await body(ctx.req, z.object({ associationId: z.string().uuid().optional(), kind: z.enum(["accompagnamento", "organizzativo", "informazioni", "contatto_referente"]), message: z.string().min(2).max(1000), appointmentId: z.string().uuid().nullish(), preferredTime: z.string().max(120).nullish() }));
  const subject = await subjectFrom(ctx, "supporto_richiedere");
  const view = await associationView(ctx.user, subject);
  const associationId = b.associationId ?? view.membership?.associationId;
  if (b.appointmentId) await getAppointment(ctx.user, b.appointmentId, subject);
  const r = await withAgent("community", (q) =>
    createSupportRequest(q, { citizenId: subject.citizenId, associationId: associationId ?? "00000000-0000-0000-0000-000000000000", kind: b.kind, message: b.message, appointmentId: b.appointmentId ?? null, preferredTime: b.preferredTime ?? null, createdVia: subject.isSelf ? "app" : "delegato", requestedBy: ctx.user.id, from: "navigator" }),
  );
  return { request: r };
});
