import { route, STAFF } from "@/server/http";
import { overview } from "@/server/services/control";

export const GET = route(STAFF, async ({ user, url }) => overview(user, url.searchParams.get("campaignId")));
