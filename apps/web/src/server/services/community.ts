import "server-only";
import type { Q } from "../db";
import { conflict, forbidden, notFound } from "../errors";
import { audit, emit, notifyCitizen, track } from "../events";
import type { AgentKey } from "../agents/registry";
import { dayShort, whenLong } from "../util";

/**
 * Community Agent: collegamento organizzativo tra la persona e la sua associazione.
 * Condivide solo gli ambiti autorizzati; l'associazione non vede mai lo spazio sanitario.
 */
export const SUPPORT_KIND_LABEL: Record<string, string> = {
  accompagnamento: "Accompagnamento",
  organizzativo: "Supporto organizzativo",
  informazioni: "Informazioni",
  contatto_referente: "Contatto con il referente",
};

export async function createSupportRequest(
  q: Q,
  r: { citizenId: string; associationId: string; kind: string; message: string; appointmentId?: string | null; preferredTime?: string | null; createdVia: "app" | "voce" | "operatore" | "delegato"; requestedBy: string | null; correlationId?: string | null; from?: AgentKey },
) {
  return track(q, "community", "inoltra_richiesta", { kind: r.kind, via: r.createdVia }, async () => {
    const m = await q.one<{ shared_scopes: string[]; name: string; organization_id: string }>(
      "select m.shared_scopes, a.name, a.organization_id from association_memberships m join associations a on a.id = m.association_id where m.citizen_id = $1 and m.association_id = $2 and m.status = 'active'",
      [r.citizenId, r.associationId],
    );
    if (!m) throw forbidden("Nessun collegamento attivo con questa associazione.");
    if (!m.shared_scopes.includes("richieste_supporto")) throw forbidden("Le richieste di supporto non sono tra gli ambiti condivisi con l'associazione.");
    let apptInfo: { label: string } | null = null;
    if (r.appointmentId) {
      const a = await q.one<{ starts_at: string; site: string; citizen_id: string }>("select a.starts_at, s.name as site, a.citizen_id from appointments a join sites s on s.id = a.site_id where a.id = $1", [r.appointmentId]);
      if (!a || a.citizen_id !== r.citizenId) throw notFound("Appuntamento");
      apptInfo = { label: `${whenLong(a.starts_at)}, ${a.site}` };
    }
    const row = await q.one<{ id: string }>(
      `insert into support_requests (citizen_id, association_id, requested_by_user, kind, message, appointment_id, preferred_time, created_via)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [r.citizenId, r.associationId, r.requestedBy, r.kind, r.message.slice(0, 1000), r.appointmentId ?? null, r.preferredTime ?? null, r.createdVia],
    );
    const c = await q.one<{ first_name: string; last_name: string; organization_id: string }>("select first_name, last_name, organization_id from citizens where id = $1", [r.citizenId]);
    await emit(q, {
      type: "support.requested",
      summary: `Richiesta di ${SUPPORT_KIND_LABEL[r.kind]?.toLowerCase() ?? r.kind} a ${m.name} per ${c?.first_name} ${c?.last_name.charAt(0)}.${apptInfo ? ` · ${apptInfo.label}` : ""}`,
      agents: [r.from ?? "navigator", "guardian", "community"].filter((x, i, a) => a.indexOf(x) === i) as AgentKey[],
      actorKind: r.createdVia === "delegato" ? "delegate" : r.createdVia === "app" ? "citizen" : "agent",
      actorId: r.requestedBy,
      citizenId: r.citizenId,
      associationId: r.associationId,
      organizationId: c?.organization_id ?? null,
      correlationId: r.correlationId,
      payload: { requestId: row!.id, kind: r.kind, via: r.createdVia },
    });
    await notifyCitizen(q, r.citizenId, { kind: "supporto", title: "Richiesta inviata", body: `${m.name} ha ricevuto la tua richiesta di ${SUPPORT_KIND_LABEL[r.kind]?.toLowerCase()}. Ti risponderà un referente.`, refType: "support_request", refId: row!.id });
    return { id: row!.id, associationName: m.name, appointment: apptInfo };
  });
}

export async function updateSupportRequest(q: Q, id: string, associationId: string, patch: { status?: string; response?: string; assignedTo?: string }, actor: { id: string; name: string }) {
  return track(q, "community", "aggiorna_richiesta", { id, ...patch }, async () => {
    const r = await q.one<{ id: string; citizen_id: string; status: string; kind: string; association_id: string }>("select id, citizen_id, status, kind, association_id from support_requests where id = $1", [id]);
    if (!r || r.association_id !== associationId) throw notFound("Richiesta");
    await q.all(
      "update support_requests set status = coalesce($2, status), response = coalesce($3, response), assigned_to = coalesce($4, assigned_to), updated_at = now() where id = $1",
      [id, patch.status ?? null, patch.response ?? null, patch.assignedTo ?? null],
    );
    await audit(q, { entity: "support_request", entityId: id, action: "aggiorna", before: r.status, after: patch, actorKind: "association", actorId: actor.id });
    const label = { presa_in_carico: "presa in carico", completata: "completata", annullata: "annullata", nuova: "ricevuta" }[patch.status ?? r.status] ?? "aggiornata";
    await notifyCitizen(q, r.citizen_id, { kind: "supporto", title: "Risposta dall'associazione", body: `La tua richiesta è stata ${label}${patch.response ? `: ${patch.response.slice(0, 120)}` : "."}`, refType: "support_request", refId: id });
    await emit(q, { type: "support.updated", summary: `Richiesta di ${SUPPORT_KIND_LABEL[r.kind]?.toLowerCase()} ${label} da ${actor.name}`, agents: ["community"], actorKind: "association", actorId: actor.id, citizenId: r.citizen_id, associationId, payload: { requestId: id, status: patch.status } });
    return { id, status: patch.status ?? r.status };
  });
}

export const ASSOCIATION_SCOPES = [
  { key: "contatti", label: "Nome e recapito", description: "Per essere ricontattata da un referente." },
  { key: "richieste_supporto", label: "Richieste di supporto", description: "Le richieste che invii tu." },
  { key: "appuntamenti", label: "Data e luogo degli appuntamenti", description: "Solo data, ora e sede: utile per l'accompagnamento. Mai esiti o documenti." },
];

export async function linkAssociation(q: Q, citizenId: string, associationId: string, scopes: string[], actor: { id: string; kind: "citizen" | "delegate" }) {
  return track(q, "community", "collega_associazione", { associationId, scopes }, async () => {
    const valid = scopes.filter((s) => ASSOCIATION_SCOPES.some((x) => x.key === s));
    if (!valid.includes("contatti")) valid.unshift("contatti");
    const a = await q.one<{ name: string }>("select name from associations where id = $1", [associationId]);
    if (!a) throw notFound("Associazione");
    const consent = await q.one<{ id: string }>(
      "insert into consents (citizen_id, subject_kind, subject_id, subject_label, scopes, method, evidence) values ($1,'association',$2,$3,$4,'app',$5) returning id",
      [citizenId, associationId, a.name, valid, "Autorizzazione esplicita dall'app Aida Personal"],
    );
    await q.all(
      `insert into association_memberships (association_id, citizen_id, status, shared_scopes, consent_id, linked_at, revoked_at)
       values ($1,$2,'active',$3,$4,now(),null)
       on conflict (association_id, citizen_id) do update set status = 'active', shared_scopes = excluded.shared_scopes, consent_id = excluded.consent_id, linked_at = now(), revoked_at = null`,
      [associationId, citizenId, valid, consent!.id],
    );
    await audit(q, { entity: "association_membership", entityId: `${associationId}:${citizenId}`, action: "collega", after: valid, actorKind: actor.kind, actorId: actor.id });
    await emit(q, { type: "association.linked", summary: `Collegamento autorizzato con ${a.name} (${valid.length} ambiti condivisi)`, agents: ["guardian", "community"], actorKind: actor.kind, actorId: actor.id, citizenId, associationId, payload: { scopes: valid } });
    return { associationId, scopes: valid };
  });
}

export async function unlinkAssociation(q: Q, citizenId: string, associationId: string, actor: { id: string; kind: "citizen" | "delegate" }) {
  return track(q, "community", "scollega_associazione", { associationId }, async () => {
    const m = await q.one<{ consent_id: string | null; status: string }>("select consent_id, status from association_memberships where citizen_id = $1 and association_id = $2", [citizenId, associationId]);
    if (!m || m.status !== "active") throw conflict("Nessun collegamento attivo.");
    await q.all("update association_memberships set status = 'revoked', revoked_at = now(), shared_scopes = '{}' where citizen_id = $1 and association_id = $2", [citizenId, associationId]);
    await q.all("update consents set revoked_at = now() where citizen_id = $1 and subject_kind = 'association' and subject_id = $2 and revoked_at is null", [citizenId, associationId]);
    await audit(q, { entity: "association_membership", entityId: `${associationId}:${citizenId}`, action: "revoca", actorKind: actor.kind, actorId: actor.id });
    await emit(q, { type: "association.unlinked", summary: "Collegamento con l'associazione revocato: nessun nuovo dato condiviso", agents: ["guardian", "community"], actorKind: actor.kind, actorId: actor.id, citizenId, associationId });
    return { associationId, revoked: true };
  });
}

export async function joinActivity(q: Q, citizenId: string, activityId: string, actor: { id: string }) {
  return track(q, "community", "partecipa_attivita", { activityId }, async () => {
    const a = await q.one<{ id: string; title: string; association_id: string | null; starts_at: string; capacity: number | null }>("select e.id, e.title, s.id as association_id, e.starts_at, e.capacity from prevention_events e left join associations s on s.organization_id = e.organization_id where e.id = $1 and e.status = 'published'", [activityId]);
    if (!a) throw notFound("Attività");
    const n = await q.one<{ n: number }>("select count(*)::int n from event_registrations where event_id = $1 and status = 'attiva'", [activityId]);
    if (a.capacity && (n?.n ?? 0) >= a.capacity) throw conflict("Posti esauriti per questa attività.");
    await q.all("insert into event_registrations (event_id, citizen_id, created_by) values ($1,$2,$3) on conflict (event_id, citizen_id) do update set status = 'attiva', updated_at = now()", [activityId, citizenId, actor.id]);
    await emit(q, { type: "activity.joined", summary: `Iscrizione a «${a.title}» (${dayShort(a.starts_at)})`, agents: ["community"], actorKind: "citizen", actorId: actor.id, citizenId, associationId: a.association_id, payload: { activityId } });
    return { activityId, joined: true };
  });
}
