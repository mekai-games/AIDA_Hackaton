import "server-only";
import type { Q } from "../db";
import { env } from "../env";
import { badRequest, conflict, notFound } from "../errors";
import { audit, emit, notifyCitizen, track } from "../events";
import type { AgentKey } from "../agents/registry";
import { dayShort, EVENT_TOPIC_LABEL, PROGRAM_SHORT, romeParts, romeWeekday, timeShort, whenLong } from "../util";

const SCREENING = ["mammografia", "cervicale"];
import { syncScreeningPathway } from "./pathway";

/** Scheduling Agent: disponibilità, conferme, spostamenti, disdette, promemoria. Esegue come `aida_agent`. */

export interface ApptCtx {
  id: string;
  citizen_id: string;
  invitation_id: string | null;
  organization_id: string;
  site_id: string;
  slot_id: string | null;
  starts_at: string;
  status: string;
  title: string;
  program: string;
  district: string;
  first_name: string;
  last_name: string;
  site_name: string;
  site_address: string;
  reminder_enabled: boolean;
}

export async function loadAppointment(q: Q, id: string): Promise<ApptCtx> {
  const a = await q.one<ApptCtx>(
    `select a.id, a.citizen_id, a.invitation_id, a.organization_id, a.site_id, a.slot_id, a.starts_at, a.status, a.title, a.reminder_enabled,
            coalesce(sl.program, case when a.title ilike 'mammografia%' then 'mammografia' else 'cervicale' end) as program,
            c.district, c.first_name, c.last_name, s.name as site_name, s.address as site_address
     from appointments a join citizens c on c.id = a.citizen_id join sites s on s.id = a.site_id left join slots sl on sl.id = a.slot_id
     where a.id = $1`,
    [id],
  );
  if (!a) throw notFound("Appuntamento");
  return a;
}

export async function appointmentForInvitation(q: Q, invitationId: string): Promise<ApptCtx> {
  const row = await q.one<{ id: string }>("select id from appointments where invitation_id = $1 order by created_at desc limit 1", [invitationId]);
  if (!row) throw notFound("Appuntamento dell'invito");
  return loadAppointment(q, row.id);
}

export interface SlotOption {
  slotId: string;
  siteId: string;
  siteName: string;
  siteAddress: string;
  startsAt: string;
  travelMinutes: number;
  label: string;
  saturday: boolean;
}

export interface SlotPrefs {
  weekday?: number | null; // 0 domenica … 6 sabato
  period?: "mattina" | "pomeriggio" | "sera" | null;
  saturdayOk?: boolean | null;
  notBefore?: string | null;
  limit?: number;
}

/** Cerca posti liberi: prima la sede più vicina per tempo di viaggio, poi le altre; rispetta le preferenze. */
export async function findAlternatives(q: Q, appt: ApptCtx, prefs: SlotPrefs = {}): Promise<SlotOption[]> {
  const rows = await q.all<{ id: string; site_id: string; starts_at: string; name: string; address: string; minutes: number }>(
    `select sl.id, sl.site_id, sl.starts_at, s.name, s.address, coalesce(t.minutes, 60) as minutes
     from slots sl join sites s on s.id = sl.site_id left join travel_times t on t.site_id = s.id and t.district = $2
     where sl.program = $1 and sl.status = 'free' and sl.starts_at > greatest(now() + interval '20 hours', coalesce($3::timestamptz, now()))
       and sl.starts_at < now() + interval '40 days'
     order by sl.starts_at`,
    [appt.program, appt.district, prefs.notBefore ?? null],
  );
  const scored = rows
    .map((r) => {
      const d = new Date(r.starts_at);
      const wd = romeWeekday(d);
      const h = romeParts(d).hh;
      let score = -r.minutes * 2 - (d.getTime() - Date.now()) / 86400000;
      if (prefs.weekday != null && wd === prefs.weekday) score += 60;
      if (prefs.saturdayOk === true && wd === 6) score += 55;
      if (prefs.saturdayOk === false && wd === 6) score -= 500;
      if (prefs.period === "mattina" && h < 13) score += 30;
      if (prefs.period === "pomeriggio" && h >= 13 && h < 17) score += 30;
      if (prefs.period === "sera" && h >= 17) score += 40;
      if (prefs.period === "mattina" && h >= 13) score -= 40;
      if (prefs.period === "sera" && h < 17) score -= 40;
      return { r, score, wd };
    })
    .sort((a, b) => b.score - a.score);
  // Al massimo una proposta per giorno/sede, per offrire scelte davvero diverse.
  const seen = new Set<string>();
  const out: SlotOption[] = [];
  for (const { r, wd } of scored) {
    const k = `${r.site_id}-${dayShort(r.starts_at)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      slotId: r.id,
      siteId: r.site_id,
      siteName: r.name,
      siteAddress: r.address,
      startsAt: new Date(r.starts_at).toISOString(),
      travelMinutes: r.minutes,
      label: `${whenLong(r.starts_at)}, ${r.name}`,
      saturday: wd === 6,
    });
    if (out.length >= (prefs.limit ?? 3)) break;
  }
  if (prefs.saturdayOk !== false && !out.some((o) => o.saturday)) {
    const sat = scored.find((s) => s.wd === 6 && !out.some((o) => o.slotId === s.r.id));
    if (sat && out.length) {
      out[out.length - 1] = {
        slotId: sat.r.id,
        siteId: sat.r.site_id,
        siteName: sat.r.name,
        siteAddress: sat.r.address,
        startsAt: new Date(sat.r.starts_at).toISOString(),
        travelMinutes: sat.r.minutes,
        label: `${whenLong(sat.r.starts_at)}, ${sat.r.name}`,
        saturday: true,
      };
    }
  }
  return out;
}

export type Via = "voce" | "sms" | "link" | "app" | "operatore" | "delegato" | "assistente";
export interface Actor {
  kind: "citizen" | "delegate" | "operator" | "association" | "agent" | "system";
  id?: string | null;
  label?: string;
}

const VIA_LABEL: Record<Via, string> = {
  voce: "durante la telefonata con Aida",
  sms: "tramite SMS",
  link: "dal link di conferma",
  app: "dall'app Aida Personal",
  operatore: "da un operatore",
  delegato: "da un delegato autorizzato",
  assistente: "con l'assistente Aida nell'app",
};

async function integrationAlert(q: Q, invitationId: string | null, type: string, payload: Record<string, unknown>) {
  if (!invitationId) return;
  await q.all("insert into integration_alerts (invitation_id, event_type, payload) values ($1,$2,$3)", [invitationId, type, JSON.stringify(payload)]);
}

export async function confirmAppointment(q: Q, apptId: string, via: Via, actor: Actor, opts: { from?: AgentKey; correlationId?: string | null; origin?: "real" | "simulated" } = {}) {
  return track(q, "scheduling", "conferma", { apptId, via }, async () => {
    const a = await loadAppointment(q, apptId);
    if (["cancelled", "completed"].includes(a.status)) throw conflict("L'appuntamento non è più modificabile.");
    if (new Date(a.starts_at) < new Date()) throw conflict("L'appuntamento è già passato.");
    if (a.status !== "confirmed" && a.status !== "rescheduled") {
      await q.all("update appointments set status='confirmed', confirmed_at=now(), confirmed_via=$2, updated_at=now() where id=$1", [a.id, via]);
    }
    if (a.invitation_id) await q.all("update invitations set status = case when status = 'spostato' then 'spostato' else 'confermato' end, updated_at = now() where id = $1", [a.invitation_id]);
    await audit(q, { entity: "appointment", entityId: a.id, action: "conferma", field: "status", before: a.status, after: "confirmed", actorKind: actor.kind, actorId: actor.id, organizationId: a.organization_id, reason: VIA_LABEL[via] });
    await integrationAlert(q, a.invitation_id, "confermato", { persona: `${a.first_name} ${a.last_name}`, quando: whenLong(a.starts_at), sede: a.site_name, canale: via });
    await notifyCitizen(q, a.citizen_id, { kind: "appuntamento_modificato", title: "Appuntamento confermato", body: `${a.title}: ${whenLong(a.starts_at)}, ${a.site_name}.`, refType: "appointment", refId: a.id });
    await syncScreeningPathway(q, a.citizen_id);
    await emit(q, {
      type: "appointment.confirmed",
      summary: `${a.first_name} ${a.last_name.charAt(0)}. ha confermato ${a.title.toLowerCase()} · ${whenLong(a.starts_at)} ${VIA_LABEL[via]}`,
      agents: [opts.from ?? "orchestrator", "scheduling"].filter((x, i, arr) => arr.indexOf(x) === i) as AgentKey[],
      actorKind: actor.kind,
      actorId: actor.id,
      citizenId: a.citizen_id,
      invitationId: a.invitation_id,
      organizationId: a.organization_id,
      correlationId: opts.correlationId,
      origin: opts.origin ?? "real",
      payload: { appointmentId: a.id, via, startsAt: a.starts_at, site: a.site_name },
    });
    return { appointmentId: a.id, startsAt: a.starts_at, siteName: a.site_name, siteAddress: a.site_address, label: `${whenLong(a.starts_at)}, ${a.site_name}` };
  }, opts);
}

export async function rescheduleAppointment(q: Q, apptId: string, slotId: string, via: Via, actor: Actor, opts: { from?: AgentKey; correlationId?: string | null; origin?: "real" | "simulated" } = {}) {
  return track(q, "scheduling", "sposta", { apptId, slotId, via }, async () => {
    const a = await loadAppointment(q, apptId);
    if (["cancelled", "completed"].includes(a.status)) throw conflict("L'appuntamento non è più modificabile.");
    const slot = await q.one<{ id: string; program: string; status: string; starts_at: string; site_id: string; name: string; address: string }>(
      "select sl.id, sl.program, sl.status, sl.starts_at, sl.site_id, s.name, s.address from slots sl join sites s on s.id = sl.site_id where sl.id = $1",
      [slotId],
    );
    // Validazione deterministica: il posto deve esistere, essere libero, futuro e dello stesso programma.
    if (!slot) throw badRequest("Posto non trovato.");
    if (slot.status !== "free") throw conflict("Questo posto non è più disponibile. Scegli un'altra data.");
    if (slot.program !== a.program) throw badRequest("Il posto scelto non è per lo stesso programma.");
    if (new Date(slot.starts_at).getTime() < Date.now() + 3600e3) throw badRequest("Il posto scelto è troppo vicino o già passato.");
    const taken = await q.all("update slots set status='taken' where id=$1 and status='free' returning id", [slot.id]);
    if (!taken.length) throw conflict("Questo posto è appena stato occupato. Scegli un'altra data.");
    if (a.slot_id) await q.all("update slots set status='free' where id=$1", [a.slot_id]);
    await q.all(
      `update appointments set slot_id=$2, site_id=$3, starts_at=$4, status='rescheduled', rescheduled_from=$5, confirmed_at=now(), confirmed_via=$6, reminder_sent_at=null,
         organization_id=(select organization_id from sites where id=$3), updated_at=now() where id=$1`,
      [a.id, slot.id, slot.site_id, slot.starts_at, a.starts_at, via],
    );
    if (a.invitation_id) await q.all("update invitations set status='spostato', updated_at=now() where id=$1", [a.invitation_id]);
    await audit(q, { entity: "appointment", entityId: a.id, action: "spostamento", field: "starts_at", before: { startsAt: a.starts_at, site: a.site_name }, after: { startsAt: slot.starts_at, site: slot.name }, actorKind: actor.kind, actorId: actor.id, organizationId: a.organization_id, reason: VIA_LABEL[via] });
    await integrationAlert(q, a.invitation_id, "spostato", { persona: `${a.first_name} ${a.last_name}`, da: whenLong(a.starts_at), a: whenLong(slot.starts_at), sede: slot.name, canale: via });
    await notifyCitizen(q, a.citizen_id, { kind: "appuntamento_modificato", title: "Appuntamento aggiornato", body: `${a.title}: nuova data ${whenLong(slot.starts_at)}, ${slot.name}.`, refType: "appointment", refId: a.id });
    await syncScreeningPathway(q, a.citizen_id);
    await emit(q, {
      type: "appointment.rescheduled",
      summary: `${a.first_name} ${a.last_name.charAt(0)}.: appuntamento spostato a ${whenLong(slot.starts_at)}, ${slot.name} (${VIA_LABEL[via]})`,
      agents: [opts.from ?? "orchestrator", "scheduling"].filter((x, i, arr) => arr.indexOf(x) === i) as AgentKey[],
      actorKind: actor.kind,
      actorId: actor.id,
      citizenId: a.citizen_id,
      invitationId: a.invitation_id,
      organizationId: a.organization_id,
      correlationId: opts.correlationId,
      origin: opts.origin ?? "real",
      payload: { appointmentId: a.id, via, from: a.starts_at, to: slot.starts_at, site: slot.name },
    });
    return { appointmentId: a.id, startsAt: slot.starts_at, siteName: slot.name, siteAddress: slot.address, label: `${whenLong(slot.starts_at)}, ${slot.name}`, previous: a.starts_at };
  }, opts);
}

/**
 * Prenotazione diretta di un posto (da un evento di prevenzione), aperta a chiunque finché ci sono posti.
 * - Se la persona ha già un appuntamento attivo dello stesso programma (di un invito o no), lo sposta: mai due appuntamenti.
 * - Altrimenti crea l'appuntamento confermato; se ha un invito aperto della campagna dello stesso programma,
 *   lo lega all'invito e l'invito risulta confermato (la campagna lo conta, gli agenti smettono di sollecitare).
 * Il posto si prende in modo condizionato nella stessa transazione: con due prenotazioni simultanee una sola riesce.
 */
export async function bookSlot(q: Q, citizenId: string, slotId: string, via: Via, actor: Actor, opts: { from?: AgentKey; correlationId?: string | null } = {}) {
  return track(q, "scheduling", "prenota", { slotId, via }, async () => {
    // Una prenotazione alla volta per persona: due richieste simultanee non creano due appuntamenti.
    await q.all("select id from citizens where id = $1 for update", [citizenId]);
    const slot = await q.one<{ id: string; program: string; status: string; starts_at: string; site_id: string; duration_min: number; name: string; address: string; organization_id: string }>(
      "select sl.id, sl.program, sl.status, sl.starts_at, sl.site_id, sl.duration_min, s.name, s.address, s.organization_id from slots sl join sites s on s.id = sl.site_id where sl.id = $1",
      [slotId],
    );
    if (!slot) throw badRequest("Posto non trovato.");
    if (slot.program === "visita") throw badRequest("Questo posto non si prenota dall'app.");
    if (slot.status !== "free") throw conflict("Questo posto non è più disponibile. Scegli un altro orario.");
    if (new Date(slot.starts_at).getTime() < Date.now() + 3600e3) throw badRequest("Il posto scelto è troppo vicino o già passato.");

    const inv = await q.one<{ id: string }>(
      `select i.id from invitations i join prevention_campaigns c on c.id = i.campaign_id
       where i.citizen_id = $1 and c.program = $2 and c.status = 'active' and i.status not in ('rifiutato', 'gia_fatto', 'presentata', 'disdetto')
       order by i.invited_at desc limit 1`,
      [citizenId, slot.program],
    );
    const existing = await q.one<{ id: string }>(
      `select a.id from appointments a left join slots sl on sl.id = a.slot_id
       where a.citizen_id = $1 and a.status not in ('cancelled', 'completed') and a.starts_at > now()
         and coalesce(sl.program, case when a.kind <> 'screening' then a.kind when a.title ilike 'mammografia%' then 'mammografia' else 'cervicale' end) = $2
       order by (a.invitation_id is not distinct from $3::uuid) desc, a.starts_at limit 1`,
      [citizenId, slot.program, inv?.id ?? null],
    );
    if (existing) {
      const out = await rescheduleAppointment(q, existing.id, slotId, via, actor, { from: opts.from, correlationId: opts.correlationId });
      return { appointmentId: out.appointmentId, startsAt: out.startsAt, siteName: out.siteName, label: out.label, moved: true };
    }

    const taken = await q.all("update slots set status = 'taken' where id = $1 and status = 'free' returning id", [slot.id]);
    if (!taken.length) throw conflict("Questo posto è appena stato occupato. Scegli un altro orario.");
    const appt = await q.one<{ id: string }>(
      `insert into appointments (citizen_id, invitation_id, organization_id, site_id, slot_id, title, kind, starts_at, duration_min, status, confirmed_at, confirmed_via)
       values ($1, $2, $3, $4, $5, $6, $10, $7, $8, 'confirmed', now(), $9) returning id`,
      [citizenId, inv?.id ?? null, slot.organization_id, slot.site_id, slot.id, PROGRAM_SHORT[slot.program] ?? EVENT_TOPIC_LABEL[slot.program] ?? slot.program, slot.starts_at, slot.duration_min, via, SCREENING.includes(slot.program) ? "screening" : "prestazione"],
    );
    if (inv) await q.all("update invitations set status = 'confermato', updated_at = now() where id = $1", [inv.id]);
    const who = await q.one<{ first_name: string; last_name: string }>("select first_name, last_name from citizens where id = $1", [citizenId]);
    await audit(q, { entity: "appointment", entityId: appt!.id, action: "prenotazione", field: "status", before: null, after: { startsAt: slot.starts_at, site: slot.name }, actorKind: actor.kind, actorId: actor.id, organizationId: slot.organization_id, reason: VIA_LABEL[via] });
    await notifyCitizen(q, citizenId, { kind: "appuntamento_nuovo", title: "Appuntamento prenotato", body: `${PROGRAM_SHORT[slot.program] ?? EVENT_TOPIC_LABEL[slot.program] ?? slot.program}: ${whenLong(slot.starts_at)}, ${slot.name}.`, refType: "appointment", refId: appt!.id });
    await syncScreeningPathway(q, citizenId);
    await emit(q, {
      type: "appointment.confirmed",
      summary: `${who?.first_name ?? "Una persona"} ${who?.last_name?.charAt(0) ?? ""}. ha prenotato ${(PROGRAM_SHORT[slot.program] ?? EVENT_TOPIC_LABEL[slot.program] ?? slot.program).toLowerCase()} · ${whenLong(slot.starts_at)}, ${slot.name} (${VIA_LABEL[via]})`,
      agents: [opts.from ?? "orchestrator", "scheduling"].filter((x, i, arr) => arr.indexOf(x) === i) as AgentKey[],
      actorKind: actor.kind,
      actorId: actor.id,
      citizenId,
      invitationId: inv?.id ?? null,
      organizationId: slot.organization_id,
      correlationId: opts.correlationId,
      payload: { appointmentId: appt!.id, via, startsAt: slot.starts_at, site: slot.name, booked: true },
    });
    return { appointmentId: appt!.id, startsAt: slot.starts_at, siteName: slot.name, label: `${whenLong(slot.starts_at)}, ${slot.name}`, moved: false };
  }, opts);
}

export async function cancelAppointment(q: Q, apptId: string, via: Via, actor: Actor, reason?: string) {
  return track(q, "scheduling", "disdici", { apptId, via }, async () => {
    const a = await loadAppointment(q, apptId);
    if (["cancelled", "completed"].includes(a.status)) throw conflict("L'appuntamento non è più modificabile.");
    await q.all("update appointments set status='cancelled', updated_at=now() where id=$1", [a.id]);
    if (a.slot_id) await q.all("update slots set status='free' where id=$1", [a.slot_id]);
    if (a.invitation_id) await q.all("update invitations set status='disdetto', updated_at=now() where id=$1", [a.invitation_id]);
    await audit(q, { entity: "appointment", entityId: a.id, action: "disdetta", field: "status", before: a.status, after: "cancelled", actorKind: actor.kind, actorId: actor.id, organizationId: a.organization_id, reason });
    await integrationAlert(q, a.invitation_id, "disdetto", { persona: `${a.first_name} ${a.last_name}`, quando: whenLong(a.starts_at) });
    await notifyCitizen(q, a.citizen_id, { kind: "appuntamento_modificato", title: "Appuntamento disdetto", body: `${a.title} del ${dayShort(a.starts_at)} è stato disdetto. Il posto è tornato disponibile.`, refType: "appointment", refId: a.id });
    await syncScreeningPathway(q, a.citizen_id);
    await emit(q, { type: "appointment.cancelled", summary: `${a.first_name} ${a.last_name.charAt(0)}.: appuntamento disdetto, posto liberato`, agents: ["orchestrator", "scheduling"], actorKind: actor.kind, actorId: actor.id, citizenId: a.citizen_id, invitationId: a.invitation_id, organizationId: a.organization_id, payload: { appointmentId: a.id } });
    return { appointmentId: a.id };
  });
}

export async function completeAppointment(q: Q, apptId: string, actor: Actor, opts: { origin?: "real" | "simulated" } = {}) {
  return track(q, "scheduling", "segna_presentata", { apptId }, async () => {
    const a = await loadAppointment(q, apptId);
    await q.all("update appointments set status='completed', updated_at=now() where id=$1", [a.id]);
    if (a.invitation_id) await q.all("update invitations set status='presentata', updated_at=now() where id=$1", [a.invitation_id]);
    await audit(q, { entity: "appointment", entityId: a.id, action: "presentata", before: a.status, after: "completed", actorKind: actor.kind, actorId: actor.id, organizationId: a.organization_id });
    await syncScreeningPathway(q, a.citizen_id);
    await emit(q, { type: "appointment.completed", summary: `${a.first_name} ${a.last_name.charAt(0)}. si è presentata all'appuntamento`, agents: ["scheduling"], actorKind: actor.kind, actorId: actor.id, citizenId: a.citizen_id, invitationId: a.invitation_id, organizationId: a.organization_id, origin: opts.origin ?? "real", payload: { appointmentId: a.id } });
    return { appointmentId: a.id };
  });
}

export async function setReminder(q: Q, apptId: string, enabled: boolean, actor: Actor) {
  return track(q, "scheduling", "promemoria", { apptId, enabled }, async () => {
    const a = await loadAppointment(q, apptId);
    await q.all("update appointments set reminder_enabled=$2, updated_at=now() where id=$1", [a.id, enabled]);
    await emit(q, { type: "appointment.reminder", summary: `Promemoria ${enabled ? "attivato" : "disattivato"} per ${a.title.toLowerCase()} del ${dayShort(a.starts_at)}`, agents: ["scheduling"], actorKind: actor.kind, actorId: actor.id, citizenId: a.citizen_id, organizationId: a.organization_id, payload: { appointmentId: a.id, enabled } });
    return { appointmentId: a.id, enabled, remindAt: new Date(new Date(a.starts_at).getTime() - 86400e3).toISOString(), label: `Ti ricorderemo l'appuntamento il giorno prima, ${timeShort(a.starts_at)}.` };
  });
}

/** Link brevi per SMS e delegati: nessun dato personale nell'indirizzo. */
export const confirmLink = (code: string) => `${env().baseUrl}/c/${code}`;
export const delegateLink = (code: string) => `${env().baseUrl}/d/${code}`;
