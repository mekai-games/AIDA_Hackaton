import { route, PERSONAL } from "@/server/http";
import { revokeConsent } from "@/server/services/personal";

export const POST = route(PERSONAL, async ({ user, params }) => revokeConsent(user, params.id));
