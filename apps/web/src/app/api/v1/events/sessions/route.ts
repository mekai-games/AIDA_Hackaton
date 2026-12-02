import { OPERATORS, route } from "@/server/http";
import { listSessions } from "@/server/services/control";

export const GET = route(OPERATORS, async ({ user }) => ({ items: await listSessions(user) }));
