import { route, PERSONAL } from "@/server/http";
import { markNotificationsRead } from "@/server/services/personal";

export const POST = route(PERSONAL, async ({ user }) => markNotificationsRead(user));
