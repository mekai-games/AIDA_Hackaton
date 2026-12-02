import { z } from "zod";
import { withAgent } from "@/server/db";
import { forbidden } from "@/server/errors";
import { body, route, PERSONAL } from "@/server/http";
import { unlinkAssociation } from "@/server/services/community";

export const POST = route(PERSONAL, async ({ user, req }) => {
  const b = await body(req, z.object({ associationId: z.string().uuid() }));
  if (!user.citizenId) throw forbidden();
  return withAgent("community", (q) => unlinkAssociation(q, user.citizenId!, b.associationId, { id: user.id, kind: "citizen" }));
});
