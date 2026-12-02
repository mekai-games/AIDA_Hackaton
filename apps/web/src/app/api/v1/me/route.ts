import { route, PERSONAL } from "@/server/http";
import { subjectsFor } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user }) => ({
  user: { id: user.id, email: user.email, role: user.role, displayName: user.displayName },
  citizenId: user.citizenId,
  subjects: await subjectsFor(user),
  demo: true,
  notices: ["Account dimostrativo con dati sintetici. Nessuna verifica istituzionale reale dell'identità."],
}));
