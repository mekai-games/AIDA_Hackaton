import { z } from "zod";
import { withAgent } from "@/server/db";
import { body, route, PERSONAL } from "@/server/http";
import { authorizeManage, getAppointment } from "@/server/services/personal";
import { setReminder } from "@/server/services/scheduling";

export const POST = route(PERSONAL, async ({ user, params, req }) => {
  const b = await body(req, z.object({ enabled: z.boolean() }));
  await authorizeManage(user, params.id);
  const r = await withAgent("scheduling", (q) => setReminder(q, params.id, b.enabled, { kind: "citizen", id: user.id }));
  return { appointment: (await getAppointment(user, params.id)).appt, label: r.label, remindAt: r.remindAt };
});
