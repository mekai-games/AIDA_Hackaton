import { route, STAFF } from "@/server/http";
import { listInvitations } from "@/server/services/control";

export const GET = route(STAFF, async ({ user, url }) => {
  const s = url.searchParams;
  return listInvitations(user, { bucket: s.get("bucket"), campaignId: s.get("campaignId"), status: s.get("status"), district: s.get("district"), channel: s.get("channel"), q: s.get("q"), sort: s.get("sort"), page: Number(s.get("page") ?? 1), pageSize: Number(s.get("pageSize") ?? 50) });
});
