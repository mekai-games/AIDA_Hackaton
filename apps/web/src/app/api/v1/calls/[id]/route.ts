import { getCall } from "@/server/agents/voice";
import { route, STAFF } from "@/server/http";

export const GET = route(STAFF, async ({ user, params }) => getCall(user, params.id));
