import "server-only";
import { claimsFor, type SessionUser } from "../auth";
import { withAgent, withUser } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import type { Q } from "../db";
import { audit, emit, notifyCitizen, track } from "../events";
import { syncScreeningPathway } from "./pathway";
import { bookSlot } from "./scheduling";
import { getAppointment } from "./personal";
import { dayLong, EVENT_KIND_LABEL, EVENT_TOPIC_LABEL, romeDate, timeShort, whenLong } from "../util";
import type { Subject } from "./personal";

/**
 * Eventi di prevenzione: ciò che si offre (data, luogo, posti), da qualunque organizzatore.
 * Letture come utente (RLS: bozze e annullati visibili solo all'organizzatore); i conteggi delle iscrizioni
 * sono aggregati e si leggono come modulo agentico, senza esporre chi si è iscritto.
 */

export const TOPIC_LABEL = EVENT_TOPIC_LABEL;
export const TOPICS = Object.keys(TOPIC_LABEL);
export const KIND_LABEL = EVENT_KIND_LABEL;

/** I posti si prenotano fino a un'ora prima. */
const SLOT_FREE = "s.status = 'free' and s.starts_at > now() + interval '1 hour'";

interface EventRow {
  id: string; title: string; description: string; audience: string | null; topic: string; kind: string; participation: string; status: string;
  starts_at: Date; ends_at: Date; organization_id: string; org_name: string; org_kind: string; association_id: string | null; campaign_id: string | null;
  place_name: string; address: string | null; lat: number | null; lng: number | null; capacity: number | null; site_id: string | null; online_url: string | null;
  free_slots: number; me_registered: boolean; me_appointment: string | null;
}

const EVENT_SQL = `
  select e.id, e.title, e.description, e.audience, e.topic, e.kind, e.participation, e.status, e.starts_at, e.ends_at,
         e.organization_id, o.name as org_name, o.kind as org_kind, a.id as association_id, e.campaign_id,
         e.place_name, e.address, e.lat, e.lng, e.capacity, e.site_id, e.online_url,
         (select count(*)::int from slots s where s.event_id = e.id and ${SLOT_FREE}) as free_slots,
         ($1::uuid is not null and exists (select 1 from event_registrations r where r.event_id = e.id and r.citizen_id = $1::uuid and r.status = 'attiva')) as me_registered,
         (select ap.id from appointments ap join slots s on s.id = ap.slot_id
           where s.event_id = e.id and ap.citizen_id = $1::uuid and ap.status not in ('cancelled', 'completed') and ap.starts_at > now() limit 1) as me_appointment
  from prevention_events e
  join organizations o on o.id = e.organization_id
  left join associations a on a.organization_id = e.organization_id`;

export type PreventionEventView = ReturnType<typeof toView>;

function toView(r: EventRow, registered: number) {
  const free = r.participation === "posto" ? r.free_slots : null;
  const reg = r.participation === "iscrizione" ? registered : null;
  const open = r.status === "published" && new Date(r.ends_at).getTime() > Date.now();
  const available =
    open && (r.participation === "posto" ? (free ?? 0) > 0 : r.participation === "iscrizione" ? r.capacity == null || registered < r.capacity : true);
  const label =
    r.participation === "posto"
      ? free ? `${free} ${free === 1 ? "posto libero" : "posti liberi"}` : "Posti esauriti"
      : r.participation === "iscrizione"
        ? r.capacity != null
          ? registered >= r.capacity ? "Posti esauriti" : `${r.capacity - registered} posti su ${r.capacity}`
          : `${registered} iscritti`
        : "Accesso libero";
  const multiDay = new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime() > 24 * 3600e3;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    audience: r.audience,
    topic: r.topic,
    topicLabel: TOPIC_LABEL[r.topic] ?? r.topic,
    kind: r.kind,
    kindLabel: KIND_LABEL[r.kind] ?? r.kind,
    participation: r.participation,
    status: r.status,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    dateLabel: multiDay ? `Fino a ${dayLong(r.ends_at)}` : whenLong(r.starts_at),
    organizer: { id: r.organization_id, name: r.org_name, kind: r.org_kind as "asl" | "association" | "platform", associationId: r.association_id },
    campaignId: r.campaign_id,
    place: { name: r.place_name, address: r.address, lat: r.lat, lng: r.lng, siteId: r.site_id, onlineUrl: r.online_url },
    availability: { available, freeSlots: free, registered: reg, capacity: r.participation === "iscrizione" ? r.capacity : null, label },
    me: { registered: r.me_registered, appointmentId: r.me_appointment },
  };
}

async function registeredCounts(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await withAgent("community", (q) =>
    q.all<{ event_id: string; n: number }>("select event_id, count(*)::int as n from event_registrations where status = 'attiva' and event_id = any($1::uuid[]) group by event_id", [ids]),
  );
  return new Map(rows.map((r) => [r.event_id, r.n]));
}

/** Ordine: prima ciò che accade prima (gli eventi già in corso, come i punti di screening, contano da adesso). */
const ORDER = "order by greatest(e.starts_at, now()), e.title";

async function loadEvents(user: SessionUser, where: string, params: unknown[], subject?: Subject | null) {
  const rows = await withUser(claimsFor(user), (q) => q.all<EventRow>(`${EVENT_SQL} ${where} ${ORDER}`, [subject?.citizenId ?? null, ...params]));
  const counts = await registeredCounts(rows.map((r) => r.id));
  return rows.map((r) => toView(r, counts.get(r.id) ?? 0));
}

export async function listPreventionEvents(user: SessionUser, f: { topic?: string | null; includeAll?: boolean; subject?: Subject | null }) {
  const all = await loadEvents(user, f.includeAll ? "" : "where e.status = 'published' and e.ends_at > now()", [], f.subject);
  // Chi è già iscritto o ha un appuntamento ritrova l'evento anche quando è pieno (per vederlo o annullare).
  const pool = f.includeAll ? all : all.filter((e) => e.availability.available || e.me.registered || e.me.appointmentId != null);
  const topics = TOPICS.map((key) => ({ key, label: TOPIC_LABEL[key], count: pool.filter((e) => e.topic === key).length })).filter((t) => t.count > 0);
  const items = f.topic ? pool.filter((e) => e.topic === f.topic) : pool;
  if (f.includeAll) {
    const myOrganizationId = await actingOrg(user).then((o) => o.orgId).catch(() => null);
    const sites =
      user.role === "institutional_operator" || user.role === "administrator"
        ? await withUser(claimsFor(user), (q) =>
            q.all<{ id: string; name: string; address: string; lat: number | null; lng: number | null }>(
              "select id, name, address, lat, lng from sites where organization_id = coalesce(aida.org_id(), organization_id) order by name",
            ),
          )
        : [];
    return { items, topics, sites, myOrganizationId };
  }
  return { items, topics };
}

export async function getPreventionEvent(user: SessionUser, id: string, subject?: Subject | null) {
  const [ev] = await loadEvents(user, "where e.id = $2::uuid", [id], subject);
  if (!ev) throw notFound("Evento");
  const days =
    ev.participation === "posto"
      ? await withUser(claimsFor(user), (q) =>
          q.all<{ day: string; free: number; first: Date }>(
            `select to_char(s.starts_at at time zone 'Europe/Rome', 'YYYY-MM-DD') as day, count(*)::int as free, min(s.starts_at) as first
             from slots s where s.event_id = $1 and ${SLOT_FREE} group by 1 order by 1 limit 60`,
            [id],
          ),
        )
      : [];
  return { ...ev, days: days.map((d) => ({ day: d.day, label: dayLong(d.first), free: d.free })) };
}

export async function eventSlots(user: SessionUser, id: string, day: string) {
  const rows = await withUser(claimsFor(user), (q) =>
    q.all<{ id: string; starts_at: Date }>(
      `select s.id, s.starts_at from slots s join prevention_events e on e.id = s.event_id
       where s.event_id = $1 and ${SLOT_FREE} and (s.starts_at at time zone 'Europe/Rome')::date = $2::date
       order by s.starts_at`,
      [id, day],
    ),
  );
  return rows.map((r) => ({ slotId: r.id, startsAt: new Date(r.starts_at).toISOString(), label: timeShort(r.starts_at) }));
}

// ───────────── Prenotazione e iscrizione ─────────────

/** Prenota un orario di un evento con posti: con conferma esplicita, per sé o per una persona assistita con delega. */
export async function bookEvent(user: SessionUser, eventId: string, slotId: string, subject: Subject) {
  if (!subject.isSelf && !subject.scopes.includes("appuntamenti_gestire")) throw forbidden("La delega non consente di prenotare appuntamenti.");
  const ok = await withUser(claimsFor(user), (q) =>
    q.one<{ id: string }>(
      "select s.id from slots s join prevention_events e on e.id = s.event_id where s.id = $1 and e.id = $2 and e.status = 'published' and e.participation = 'posto'",
      [slotId, eventId],
    ),
  );
  if (!ok) throw badRequest("Questo orario non appartiene all'evento.");
  const out = await withAgent("scheduling", (q) =>
    bookSlot(q, subject.citizenId, slotId, subject.isSelf ? "app" : "delegato", { kind: subject.isSelf ? "citizen" : "delegate", id: user.id }, { from: "navigator" }),
  );
  return { appointment: (await getAppointment(user, out.appointmentId, subject)).appt, moved: out.moved };
}

interface RegEvent { id: string; title: string; participation: string; status: string; ends_at: Date; capacity: number | null; organization_id: string; association_id: string | null }

async function regEvent(user: SessionUser, eventId: string) {
  const ev = await withUser(claimsFor(user), (q) =>
    q.one<RegEvent>(
      "select e.id, e.title, e.participation, e.status, e.ends_at, e.capacity, e.organization_id, a.id as association_id from prevention_events e left join associations a on a.organization_id = e.organization_id where e.id = $1",
      [eventId],
    ),
  );
  if (!ev) throw notFound("Evento");
  return ev;
}

/** Iscrizione a un evento: il contatto arriva all'organizzatore solo con consenso esplicito (shareContact). */
export async function registerEvent(user: SessionUser, eventId: string, subject: Subject, shareContact: boolean) {
  if (!subject.isSelf && !subject.scopes.includes("supporto_richiedere")) throw forbidden("La delega non consente di iscrivere la persona.");
  const ev = await regEvent(user, eventId);
  if (ev.participation !== "iscrizione") throw badRequest("Per questo evento non serve iscriversi.");
  if (ev.status !== "published" || new Date(ev.ends_at).getTime() < Date.now()) throw conflict("L'evento non accetta più iscrizioni.");
  await withAgent("community", (q) =>
    track(q, "community", "iscrizione_evento", { eventId }, async () => {
      // Lock sulla riga dell'evento: le iscrizioni simultanee non superano la capienza.
      await q.all("select id from prevention_events where id = $1 for update", [eventId]);
      const already = await q.one<{ status: string }>("select status from event_registrations where event_id = $1 and citizen_id = $2", [eventId, subject.citizenId]);
      if (already?.status !== "attiva" && ev.capacity != null) {
        const n = await q.one<{ n: number }>("select count(*)::int as n from event_registrations where event_id = $1 and status = 'attiva'", [eventId]);
        if ((n?.n ?? 0) >= ev.capacity) throw conflict("Posti esauriti per questo evento.");
      }
      await q.all(
        `insert into event_registrations (event_id, citizen_id, status, share_contact, created_by) values ($1, $2, 'attiva', $3, $4)
         on conflict (event_id, citizen_id) do update set status = 'attiva', share_contact = excluded.share_contact, updated_at = now()`,
        [eventId, subject.citizenId, shareContact, user.id],
      );
      await emit(q, {
        type: "prevention_event.registered",
        summary: `Nuova iscrizione a «${ev.title}»${shareContact ? " (contatto condiviso)" : ""}`,
        agents: ["community"],
        actorKind: subject.isSelf ? "citizen" : "delegate",
        actorId: user.id,
        citizenId: subject.citizenId,
        organizationId: ev.organization_id,
        associationId: ev.association_id,
        payload: { eventId, shareContact },
      });
    }),
  );
  return { eventId, registered: true };
}

export async function unregisterEvent(user: SessionUser, eventId: string, subject: Subject) {
  if (!subject.isSelf && !subject.scopes.includes("supporto_richiedere")) throw forbidden("La delega non consente di modificare le iscrizioni.");
  const ev = await regEvent(user, eventId);
  await withAgent("community", (q) =>
    track(q, "community", "annulla_iscrizione", { eventId }, async () => {
      const r = await q.all("update event_registrations set status = 'annullata', updated_at = now() where event_id = $1 and citizen_id = $2 and status = 'attiva' returning event_id", [eventId, subject.citizenId]);
      if (!r.length) return;
      await emit(q, {
        type: "prevention_event.unregistered",
        summary: `Iscrizione annullata a «${ev.title}»`,
        agents: ["community"],
        actorKind: subject.isSelf ? "citizen" : "delegate",
        actorId: user.id,
        citizenId: subject.citizenId,
        organizationId: ev.organization_id,
        associationId: ev.association_id,
        payload: { eventId },
      });
    }),
  );
  return { eventId, registered: false };
}

// ───────────── Gestione (Control Center) ─────────────

export interface EventInputT {
  title: string; description: string; audience?: string | null; topic: string; kind: string; participation: string; startsAt: string; endsAt: string;
  siteId?: string | null; placeName?: string | null; address?: string | null; lat?: number | null; lng?: number | null; capacity?: number | null; campaignId?: string | null;
  onlineUrl?: string | null;
}

/** Organizzazione per cui l'utente agisce: l'ente (operatori) o l'ente dell'associazione (referenti). */
async function actingOrg(user: SessionUser): Promise<{ orgId: string; staff: boolean; associationId: string | null }> {
  if (user.role === "institutional_operator" && user.organizationId) return { orgId: user.organizationId, staff: true, associationId: null };
  if (user.role === "association_operator" && user.associationId) {
    const a = await withUser(claimsFor(user), (q) => q.one<{ organization_id: string }>("select organization_id from associations where id = $1", [user.associationId]));
    if (a) return { orgId: a.organization_id, staff: false, associationId: user.associationId };
  }
  throw forbidden("Solo un ente o un'associazione può organizzare eventi.");
}

interface StoredEvent { id: string; organization_id: string; status: string; participation: string; topic: string; site_id: string | null; lat: number | null; lng: number | null; online_url: string | null; title: string; starts_at: Date; ends_at: Date; campaign_id: string | null }
type Place = { name: string; address: string | null; lat: number | null; lng: number | null; onlineUrl: string | null };

/** Applica le regole di un evento (iter, sede, campagna, coordinate) e restituisce i valori da salvare. */
async function validated(user: SessionUser, org: { orgId: string; staff: boolean }, i: EventInputT) {
  if (new Date(i.endsAt).getTime() < new Date(i.startsAt).getTime()) throw badRequest("La fine deve essere dopo l'inizio.");
  if (i.participation === "posto") {
    if (!org.staff) throw forbidden("Gli eventi con orari da prenotare li organizza un ente con sedi proprie.");
    if (!i.siteId) throw badRequest("Per un evento con orari da prenotare serve una sede dell'ente.");
  }
  if (i.campaignId) {
    if (!org.staff) throw forbidden("Solo l'ente che gestisce la campagna può legarle un evento.");
    const c = await withUser(claimsFor(user), (q) => q.one<{ organization_id: string }>("select organization_id from prevention_campaigns where id = $1", [i.campaignId]));
    if (!c || c.organization_id !== org.orgId) throw forbidden("La campagna non è del tuo ente.");
  }
  const onlineUrl = i.onlineUrl?.trim() || null;
  let place = { name: i.placeName?.trim() || (onlineUrl ? "Online" : null), address: i.address ?? null, lat: i.lat ?? null, lng: i.lng ?? null, onlineUrl };
  if (i.siteId) {
    const s = await withUser(claimsFor(user), (q) => q.one<{ name: string; address: string; lat: number | null; lng: number | null; organization_id: string }>("select name, address, lat, lng, organization_id from sites where id = $1", [i.siteId]));
    if (!s || s.organization_id !== org.orgId) throw badRequest("Sede non valida.");
    place = { name: i.placeName || s.name, address: i.address || s.address, lat: i.lat ?? s.lat, lng: i.lng ?? s.lng, onlineUrl };
  }
  if (!place.name) throw badRequest("Indica il luogo dell'evento, oppure il collegamento se è online.");
  return place as Place;
}

export async function createPreventionEvent(user: SessionUser, i: EventInputT) {
  const org = await actingOrg(user);
  const place = await validated(user, org, i);
  return withAgent("community", (q) =>
    track(q, "community", "crea_evento", { title: i.title }, async () => {
      const row = await q.one<{ id: string }>(
        `insert into prevention_events (organization_id, campaign_id, topic, kind, title, description, audience, participation, starts_at, ends_at, site_id, place_name, address, lat, lng, capacity, online_url, status, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'draft',$18) returning id`,
        [org.orgId, i.campaignId ?? null, i.topic, i.kind, i.title, i.description ?? "", i.audience ?? null, i.participation, i.startsAt, i.endsAt, i.siteId ?? null,
         place.name, place.address, place.lat, place.lng, i.participation === "iscrizione" ? (i.capacity ?? null) : null, place.onlineUrl, user.id],
      );
      return { id: row!.id };
    }),
  );
}

async function ownEvent(user: SessionUser, id: string) {
  const org = await actingOrg(user);
  const ev = await withUser(claimsFor(user), (q) => q.one<StoredEvent>("select id, organization_id, status, participation, topic, site_id, lat, lng, online_url, title, starts_at, ends_at, campaign_id from prevention_events where id = $1", [id]));
  if (!ev) throw notFound("Evento");
  if (ev.organization_id !== org.orgId) throw forbidden("Solo chi organizza l'evento può modificarlo.");
  return { ev, org };
}

export async function updatePreventionEvent(user: SessionUser, id: string, patch: Partial<EventInputT> & { status?: string }) {
  const { ev, org } = await ownEvent(user, id);
  if (ev.status === "cancelled") throw conflict("Un evento annullato non si modifica.");
  const fields = Object.entries(patch).filter(([k, v]) => k !== "status" && v !== undefined).map(([k]) => k);
  let place: Place | null = null;
  if (fields.length) {
    if (ev.participation === "posto" && patch.participation && patch.participation !== "posto") throw badRequest("L'iter di un evento con posti non si cambia.");
    if (ev.participation === "posto" && ((patch.topic && patch.topic !== ev.topic) || (patch.siteId !== undefined && patch.siteId !== ev.site_id))) {
      const n = await withAgent("scheduling", (q) => q.one<{ n: number }>("select count(*)::int as n from slots where event_id = $1", [id]));
      if ((n?.n ?? 0) > 0) throw badRequest("Tema e sede non si cambiano quando i posti sono già stati creati.");
    }
    const cur = await withUser(claimsFor(user), (q) => q.one<Record<string, unknown>>("select * from prevention_events where id = $1", [id]));
    const merged: EventInputT = {
      title: (patch.title ?? cur!.title) as string, description: (patch.description ?? cur!.description) as string, audience: (patch.audience !== undefined ? patch.audience : cur!.audience) as string | null,
      topic: (patch.topic ?? cur!.topic) as string, kind: (patch.kind ?? cur!.kind) as string, participation: (patch.participation ?? cur!.participation) as string,
      startsAt: patch.startsAt ?? new Date(cur!.starts_at as Date).toISOString(), endsAt: patch.endsAt ?? new Date(cur!.ends_at as Date).toISOString(),
      siteId: (patch.siteId !== undefined ? patch.siteId : cur!.site_id) as string | null, placeName: (patch.placeName ?? cur!.place_name) as string,
      address: (patch.address !== undefined ? patch.address : cur!.address) as string | null, lat: (patch.lat !== undefined ? patch.lat : cur!.lat) as number | null,
      lng: (patch.lng !== undefined ? patch.lng : cur!.lng) as number | null, capacity: (patch.capacity !== undefined ? patch.capacity : cur!.capacity) as number | null,
      campaignId: (patch.campaignId !== undefined ? patch.campaignId : cur!.campaign_id) as string | null,
      onlineUrl: (patch.onlineUrl !== undefined ? patch.onlineUrl : cur!.online_url) as string | null,
    };
    place = await validated(user, org, merged);
    await withAgent("community", (q) =>
      q.all(
        `update prevention_events set title=$2, description=$3, audience=$4, topic=$5, kind=$6, participation=$7, starts_at=$8, ends_at=$9, site_id=$10,
           place_name=$11, address=$12, lat=$13, lng=$14, capacity=$15, campaign_id=$16, online_url=$17, updated_at=now() where id=$1`,
        [id, merged.title, merged.description, merged.audience ?? null, merged.topic, merged.kind, merged.participation, merged.startsAt, merged.endsAt, merged.siteId ?? null,
         place!.name, place!.address, place!.lat, place!.lng, merged.participation === "iscrizione" ? (merged.capacity ?? null) : null, merged.campaignId ?? null, place!.onlineUrl],
      ),
    );
  }
  const status = patch.status;
  if (status && status !== ev.status) {
    if (status === "published") {
      const lat = place ? place.lat : ev.lat;
      const lng = place ? place.lng : ev.lng;
      const online = place ? place.onlineUrl : ev.online_url;
      if ((lat == null || lng == null) && !online) throw badRequest("Per pubblicare serve la posizione sulla mappa (o il collegamento, se l'evento è online).");
    }
    if (status === "draft" && ev.status === "published") throw conflict("Un evento pubblicato si può annullare, non tornare in bozza.");
  }
  await withAgent("community", (q) =>
    track(q, "community", "aggiorna_evento", { id, status: status ?? null }, async () => {
      if (status && status !== ev.status) await q.all("update prevention_events set status = $2, updated_at = now() where id = $1", [id, status]);
      if (status === "cancelled") await cancelSideEffects(q, id, ev.title, user.id, org.staff ? "operator" : "association");
      const type = status === "published" && ev.status !== "published" ? "prevention_event.published" : status === "cancelled" ? "prevention_event.cancelled" : "prevention_event.updated";
      const verb = type === "prevention_event.published" ? "Pubblicato" : type === "prevention_event.cancelled" ? "Annullato" : "Aggiornato";
      await emit(q, {
        type,
        summary: `${verb} l'evento «${place ? (patch.title ?? ev.title) : ev.title}»`,
        agents: ["community"],
        actorKind: org.staff ? "operator" : "association",
        actorId: user.id,
        organizationId: org.orgId,
        associationId: org.associationId,
        payload: { eventId: id },
      });
    }),
  );
  return { id, status: status ?? ev.status };
}

/**
 * Annullamento di un evento: gli appuntamenti presi sui suoi posti vengono annullati (l'invito torna «da riprogrammare»),
 * i posti liberi spariscono, e chi era iscritto riceve una notifica. Nessuno resta con un impegno che non esiste più.
 */
async function cancelSideEffects(q: Q, eventId: string, title: string, actorId: string, actorKind: "operator" | "association") {
  const appts = await q.all<{ id: string; citizen_id: string; invitation_id: string | null; organization_id: string; starts_at: Date }>(
    `select a.id, a.citizen_id, a.invitation_id, a.organization_id, a.starts_at from appointments a join slots s on s.id = a.slot_id
     where s.event_id = $1 and a.status not in ('cancelled', 'completed')`,
    [eventId],
  );
  for (const a of appts) {
    await q.all("update appointments set status = 'cancelled', slot_id = null, updated_at = now() where id = $1", [a.id]);
    if (a.invitation_id) await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1", [a.invitation_id]);
    await audit(q, { entity: "appointment", entityId: a.id, action: "disdetta", field: "status", before: "confirmed", after: "cancelled", actorKind, actorId, organizationId: a.organization_id, reason: "Evento annullato dall'organizzatore" });
    await notifyCitizen(q, a.citizen_id, { kind: "appuntamento_modificato", title: "Appuntamento annullato", body: `«${title}» è stato annullato dall'organizzatore. Cerca un'altra data negli Eventi.`, refType: "appointment", refId: a.id });
    await syncScreeningPathway(q, a.citizen_id);
  }
  await q.all("delete from slots where event_id = $1 and status = 'free'", [eventId]);
  await q.all("update slots set status = 'taken' where event_id = $1", [eventId]);
  const regs = await q.all<{ citizen_id: string }>("select citizen_id from event_registrations where event_id = $1 and status = 'attiva'", [eventId]);
  for (const r of regs) {
    await notifyCitizen(q, r.citizen_id, { kind: "associazione", title: "Evento annullato", body: `«${title}» è stato annullato dall'organizzatore.` });
  }
}

/** Genera i posti di un evento con posti dell'ente: per ogni giorno, fasce da `from` a `to` di `durationMin` minuti. */
export async function generateSlots(user: SessionUser, id: string, g: { days: string[]; from: string; to: string; durationMin: number }) {
  const { ev, org } = await ownEvent(user, id);
  if (!org.staff) throw forbidden("I posti di esame li genera l'ente sanitario.");
  if (ev.participation !== "posto" || !ev.site_id) throw badRequest("Questo evento non ha posti da prenotare.");
  const [fh, fm] = g.from.split(":").map(Number);
  const [th, tm] = g.to.split(":").map(Number);
  const starts: Date[] = [];
  for (const day of g.days) {
    const [y, m, d] = day.split("-").map(Number);
    for (let t = fh * 60 + fm; t + g.durationMin <= th * 60 + tm; t += g.durationMin) {
      const at = romeDate(y, m, d, Math.floor(t / 60), t % 60);
      if (at.getTime() < new Date(ev.starts_at).getTime() || at.getTime() + g.durationMin * 60e3 > new Date(ev.ends_at).getTime()) {
        throw badRequest("Gli orari devono stare dentro il periodo dell'evento.");
      }
      starts.push(at);
    }
  }
  if (!starts.length) throw badRequest("Nessun orario nella fascia indicata.");
  if (starts.length > 500) throw badRequest("Troppi posti in una volta (massimo 500).");
  return withAgent("scheduling", (q) =>
    track(q, "scheduling", "genera_posti", { eventId: id, n: starts.length }, async () => {
      const values = starts.map((_, i) => `($1, $2, $3, $4, $${i + 5})`).join(",");
      await q.all(`insert into slots (site_id, program, event_id, duration_min, starts_at) values ${values}`, [ev.site_id, ev.topic, id, g.durationMin, ...starts.map((d) => d.toISOString())]);
      return { created: starts.length };
    }),
  );
}
