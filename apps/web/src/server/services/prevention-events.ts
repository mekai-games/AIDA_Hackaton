import "server-only";
import { claimsFor, type SessionUser } from "../auth";
import { withAgent, withUser } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { emit, track } from "../events";
import { bookSlot } from "./scheduling";
import { getAppointment } from "./personal";
import { dayLong, timeShort, whenLong } from "../util";
import type { Subject } from "./personal";

/**
 * Eventi di prevenzione: ciò che si offre (data, luogo, posti), da qualunque organizzatore.
 * Letture come utente (RLS: bozze e annullati visibili solo all'organizzatore); i conteggi delle iscrizioni
 * sono aggregati e si leggono come modulo agentico, senza esporre chi si è iscritto.
 */

export const TOPIC_LABEL: Record<string, string> = {
  mammografia: "Mammografia",
  cervicale: "Pap test e HPV test",
  colon: "Colon-retto",
  vaccinazioni: "Vaccinazioni",
  cuore: "Cuore e pressione",
  stili_di_vita: "Stili di vita",
  generale: "Prevenzione in generale",
};
export const TOPICS = Object.keys(TOPIC_LABEL);

export const KIND_LABEL: Record<string, string> = {
  esame: "Esame",
  informativa: "Incontro informativo",
  incontro: "Incontro",
  accompagnamento: "Accompagnamento",
  sportello: "Sportello",
};

/** I posti si prenotano fino a un'ora prima. */
const SLOT_FREE = "s.status = 'free' and s.starts_at > now() + interval '1 hour'";

interface EventRow {
  id: string; title: string; description: string; audience: string | null; topic: string; kind: string; participation: string; status: string;
  starts_at: Date; ends_at: Date; organization_id: string; org_name: string; org_kind: string; association_id: string | null; campaign_id: string | null;
  place_name: string; address: string | null; lat: number | null; lng: number | null; capacity: number | null;
  free_slots: number; me_registered: boolean; me_appointment: string | null;
}

const EVENT_SQL = `
  select e.id, e.title, e.description, e.audience, e.topic, e.kind, e.participation, e.status, e.starts_at, e.ends_at,
         e.organization_id, o.name as org_name, o.kind as org_kind, a.id as association_id, e.campaign_id,
         e.place_name, e.address, e.lat, e.lng, e.capacity,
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
    place: { name: r.place_name, address: r.address, lat: r.lat, lng: r.lng },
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
  const pool = f.includeAll ? all : all.filter((e) => e.availability.available);
  const topics = TOPICS.map((key) => ({ key, label: TOPIC_LABEL[key], count: pool.filter((e) => e.topic === key).length })).filter((t) => t.count > 0);
  const items = f.topic ? pool.filter((e) => e.topic === f.topic) : pool;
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
