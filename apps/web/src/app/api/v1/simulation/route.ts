import { simulate } from "@/server/agents/insight";
import { route, STAFF } from "@/server/http";

export const POST = route(STAFF, async ({ user }) => simulate(user));
