import { z } from "zod";
import { body, publicRoute } from "@/server/http";
import { linkAlternatives, linkConfirm, linkReschedule, linkView } from "@/server/services/links";

const kindOf = (url: URL) => (url.searchParams.get("k") === "d" ? "delegate" : "invitee") as "delegate" | "invitee";

export const GET = publicRoute(async ({ params, url }) => {
  if (url.searchParams.get("alternatives")) return { items: await linkAlternatives(params.code, kindOf(url)) };
  return linkView(params.code, kindOf(url));
});
export const POST = publicRoute(async ({ params, url, req }) => {
  const b = await body(req, z.object({ action: z.enum(["confirm", "reschedule"]), slotId: z.string().uuid().optional() }));
  return b.action === "confirm" ? linkConfirm(params.code, kindOf(url)) : linkReschedule(params.code, kindOf(url), b.slotId ?? "");
});
