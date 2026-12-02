import { route, PERSONAL } from "@/server/http";
import { revokeDelegate } from "@/server/services/personal";

export const DELETE = route(PERSONAL, async ({ user, params }) => revokeDelegate(user, params.id));
