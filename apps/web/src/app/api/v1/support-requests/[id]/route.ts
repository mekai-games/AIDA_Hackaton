import { z } from "zod";
import { withAgent } from "@/server/db";
import { forbidden } from "@/server/errors";
import { body, route } from "@/server/http";
import { updateSupportRequest } from "@/server/services/community";

export const PATCH = route(["association_operator"], async ({ user, params, req }) => {
  const b = await body(req, z.object({ status: z.enum(["nuova", "presa_in_carico", "completata", "annullata"]).optional(), response: z.string().max(500).optional(), assignedTo: z.string().max(80).optional() }));
  if (!user.associationId) throw forbidden();
  return withAgent("community", (q) => updateSupportRequest(q, params.id, user.associationId!, b, { id: user.id, name: user.displayName }));
});
