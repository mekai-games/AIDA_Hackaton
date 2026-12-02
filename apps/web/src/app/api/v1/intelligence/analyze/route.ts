import { analyzeBarriers } from "@/server/agents/insight";
import { route } from "@/server/http";

export const POST = route(["institutional_operator", "administrator"], async ({ user }) => analyzeBarriers(user));
