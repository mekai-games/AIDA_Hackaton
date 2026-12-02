import { endCall } from "@/server/agents/voice";
import { route } from "@/server/http";

export const POST = route(["institutional_operator"], async ({ user, params }) => endCall(user, params.id));
