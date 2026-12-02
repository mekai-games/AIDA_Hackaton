import { claimsFor } from "@/server/auth";
import { withUser } from "@/server/db";
import { OPERATORS, route } from "@/server/http";

export const GET = route(OPERATORS, async ({ user }) => ({
  items: await withUser(claimsFor(user), (q) => q.all("select h.*, c.first_name, c.last_name from human_interventions h left join citizens c on c.id = h.citizen_id order by (h.status = 'done'), (h.priority = 'alta') desc, h.created_at desc limit 60")),
}));
