import { route, PERSONAL } from "@/server/http";
import { notificationsFor } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user }) => notificationsFor(user));
