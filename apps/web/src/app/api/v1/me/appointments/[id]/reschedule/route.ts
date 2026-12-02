import { z } from "zod";
import { withAgent } from "@/server/db";
import { badRequest } from "@/server/errors";
import { body, route, PERSONAL } from "@/server/http";
import { authorizeManage, getAppointment } from "@/server/services/personal";
import { rescheduleAppointment } from "@/server/services/scheduling";

/** Modifica che richiede conferma esplicita (confirm: true) e validazione del posto lato server. */
export const POST = route(PERSONAL, async ({ user, params, req }) => {
  const b = await body(req, z.object({ slotId: z.string().uuid(), confirm: z.literal(true) }));
  if (!b.confirm) throw badRequest("Serve la conferma esplicita.");
  const { subject } = await authorizeManage(user, params.id);
  await withAgent("scheduling", (q) => rescheduleAppointment(q, params.id, b.slotId, subject.isSelf ? "app" : "delegato", { kind: subject.isSelf ? "citizen" : "delegate", id: user.id }, { from: "navigator" }));
  return { appointment: (await getAppointment(user, params.id)).appt };
});
