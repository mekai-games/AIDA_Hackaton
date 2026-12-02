import { route, PERSONAL } from "@/server/http";
import { alternativesFor } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user, params, url }) => {
  const sat = url.searchParams.get("saturday");
  const items = await alternativesFor(user, params.id, { period: url.searchParams.get("period"), saturday: sat == null ? null : sat === "true" });
  return { items };
});
