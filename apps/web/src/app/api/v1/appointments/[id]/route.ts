import { z } from "zod";
import { withAgent, withUser } from "@/server/db";
import { notFound } from "@/server/errors";
import { body, route } from "@/server/http";
import { cancelAppointment, completeAppointment, confirmAppointment } from "@/server/services/scheduling";

/** Operatori autorizzati: conferma, disdetta, presenza registrata. */
export const PATCH = route(["institutional_operator"], async ({ user, claims, params, req }) => {
  const b = await body(req, z.object({ action: z.enum(["confirm", "cancel", "complete"]), reason: z.string().max(300).optional() }));
  const visible = await withUser(claims, (q) => q.one("select id from appointments where id = $1", [params.id]));
  if (!visible) throw notFound("Appuntamento");
  const actor = { kind: "operator" as const, id: user.id };
  return withAgent("scheduling", (q) =>
    b.action === "confirm" ? confirmAppointment(q, params.id, "operatore", actor) : b.action === "cancel" ? cancelAppointment(q, params.id, "operatore", actor, b.reason) : completeAppointment(q, params.id, actor),
  );
});
