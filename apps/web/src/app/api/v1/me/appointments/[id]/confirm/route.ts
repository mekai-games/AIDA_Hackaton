import { withAgent } from "@/server/db";
import { route, PERSONAL } from "@/server/http";
import { authorizeManage, getAppointment } from "@/server/services/personal";
import { confirmAppointment } from "@/server/services/scheduling";

export const POST = route(PERSONAL, async ({ user, params }) => {
  const { subject } = await authorizeManage(user, params.id);
  await withAgent("scheduling", (q) => confirmAppointment(q, params.id, subject.isSelf ? "app" : "delegato", { kind: subject.isSelf ? "citizen" : "delegate", id: user.id }, { from: "navigator" }));
  return { appointment: (await getAppointment(user, params.id)).appt };
});
