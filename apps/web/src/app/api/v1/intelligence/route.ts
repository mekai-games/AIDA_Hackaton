import { intelligence } from "@/server/agents/insight";
import { route, STAFF } from "@/server/http";

export const GET = route(STAFF, async ({ user }) => intelligence(user));
