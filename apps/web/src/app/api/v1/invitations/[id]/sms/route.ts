import { z } from "zod";
import { withAgent, withUser } from "@/server/db";
import { notFound } from "@/server/errors";
import { body, route } from "@/server/http";
import { sendInvitationSms } from "@/server/services/messaging";

export const POST = route(["institutional_operator"], async ({ user, claims, params, req }) => {
  const b = await body(req, z.object({ override: z.string().min(5).max(300).optional() }));
  const visible = await withUser(claims, (q) => q.one("select id from invitations where id = $1", [params.id]));
  if (!visible) throw notFound("Invito");
  return withAgent("outreach", (q) => sendInvitationSms(q, params.id, user, { override: b.override }), claims);
});
