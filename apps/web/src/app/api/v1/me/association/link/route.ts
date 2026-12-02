import { z } from "zod";
import { withAgent } from "@/server/db";
import { forbidden } from "@/server/errors";
import { body, route, PERSONAL } from "@/server/http";
import { linkAssociation } from "@/server/services/community";

/** Collegamento esplicito, selettivo e revocabile. Solo il titolare può autorizzarlo. */
export const POST = route(PERSONAL, async ({ user, req }) => {
  const b = await body(req, z.object({ associationId: z.string().uuid(), scopes: z.array(z.string()).max(5) }));
  if (!user.citizenId) throw forbidden();
  return withAgent("community", (q) => linkAssociation(q, user.citizenId!, b.associationId, b.scopes, { id: user.id, kind: "citizen" }));
});
