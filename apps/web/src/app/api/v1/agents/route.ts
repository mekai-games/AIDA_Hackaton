import { OPERATORS, route } from "@/server/http";
import { agentsOverview } from "@/server/services/control";

export const GET = route(OPERATORS, async ({ user }) => ({ items: await agentsOverview(user) }));
