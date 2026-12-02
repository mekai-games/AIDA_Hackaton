import { route, PERSONAL } from "@/server/http";
import { profileView } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user }) => profileView(user));
