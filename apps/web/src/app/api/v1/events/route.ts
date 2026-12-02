import { OPERATORS, route } from "@/server/http";
import { listEvents } from "@/server/services/control";

export const GET = route(OPERATORS, async ({ user, url }) => ({ items: await listEvents(user, { afterId: Number(url.searchParams.get("after") ?? 0), limit: Number(url.searchParams.get("limit") ?? 80), type: url.searchParams.get("type"), correlation: url.searchParams.get("correlation") }) }));
