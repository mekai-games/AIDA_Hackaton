import { route, PERSONAL } from "@/server/http";
import { sync } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user, url }) => sync(user, url.searchParams.get("since")));
