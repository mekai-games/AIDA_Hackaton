import "server-only";
import { claimsFor, type SessionUser } from "../auth";
import { type Q, withAgent, withUser } from "../db";
import { badRequest, forbidden, notFound } from "../errors";
import { audit, emit, track } from "../events";
import { dayLong, linkCode, maskPhone, PROGRAM_SHORT, timeShort, whenLong } from "../util";
import { findAlternatives, loadAppointment } from "./scheduling";
import { activeCampaigns, ensureDemoCampaigns } from "./campagneAssociazioni";
import { ASSOCIATION_SCOPES, SUPPORT_KIND_LABEL } from "./community";

/**
 * Read model e operazioni di Aida Personal (app iOS). Ogni lettura avviene con il ruolo `authenticated`
 * e le claim del token: un identificativo cambiato nell'URL restituisce 404, mai i dati di un altro.
 */

export interface Subject {
  citizenId: string;
  isSelf: boolean;
  scopes: string[];
  name: string;
}

export const DELEGATE_SCOPES = [
  { key: "appuntamenti_vedere", label: "Vedere gli appuntamenti" },
  { key: "appuntamenti_gestire", label: "Confermare o spostare gli appuntamenti" },
  { key: "supporto_richiedere", label: "Chiedere supporto all'associazione" },
  { key: "documenti", label: "Vedere i documenti condivisi" },
  { key: "notifiche", label: "Ricevere le notifiche" },
];

export async function resolveSubject(user: SessionUser, requested?: string | null, needScope?: string): Promise<Subject> {
  return withUser(claimsFor(user), async (q) => {
    const target = requested || user.citizenId;
    if (!target) throw notFound("Profilo cittadino");
    if (target === user.citizenId) {
      const c = await q.one<{ first_name: string; last_name: string }>("select first_name, last_name from citizens where id = $1", [target]);
      if (!c) throw notFound("Profilo cittadino");
      return { citizenId: target, isSelf: true, scopes: ["*"], name: `${c.first_name} ${c.last_name}`.trim() };
    }
    const d = await q.one<{ scopes: string[]; first_name: string; last_name: string }>(
      `select d.scopes, c.first_name, c.last_name from authorized_delegates d join citizens c on c.id = d.citizen_id
       where d.citizen_id = $1 and d.delegate_user_id = $2 and d.status = 'active'`,
      [target, user.id],
    );
    if (!d) throw notFound("Persona");
    if (needScope && !d.scopes.includes(needScope)) throw forbidden("Questa operazione non è inclusa nella delega ricevuta.");
    return { citizenId: target, isSelf: false, scopes: d.scopes, name: `${d.first_name} ${d.last_name}`.trim() };
  });
}

const STATUS_LABEL: Record<string, string> = { pending: "Da confermare", confirmed: "Confermato", rescheduled: "Spostato e confermato", cancelled: "Disdetto", completed: "Svolto" };

type ApptRow = {
  id: string; title: string; kind: string; status: string; starts_at: string; duration_min: number; admin_notes: string | null; reminder_enabled: boolean;
  rescheduled_from: string | null; confirmed_via: string | null; site_id: string; site_name: string; site_address: string; site_phone: string | null; site_hours: string | null;
  lat: number | null; lng: number | null; org_name: string; program: string | null;
};

const APPT_SQL = `select a.id, a.title, a.kind, a.status, a.starts_at, a.duration_min, a.admin_notes, a.reminder_enabled, a.rescheduled_from, a.confirmed_via,
  s.id as site_id, s.name as site_name, s.address as site_address, s.phone as site_phone, s.hours as site_hours, s.lat, s.lng, o.name as org_name,
  (select pc.program from invitations i join prevention_campaigns pc on pc.id = i.campaign_id where i.id = a.invitation_id) as program
  from appointments a join sites s on s.id = a.site_id join organizations o on o.id = a.organization_id`;

export function mapAppointment(r: ApptRow, subject?: Subject) {
  const start = new Date(r.starts_at);
  const future = start.getTime() > Date.now();
  const canManage = !subject || subject.isSelf || subject.scopes.includes("appuntamenti_gestire");
  return {
    id: r.id,
    title: r.title,
    kind: r.kind,
    status: r.status,
    statusLabel: STATUS_LABEL[r.status] ?? r.status,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + r.duration_min * 60000).toISOString(),
    durationMin: r.duration_min,
    dateLabel: dayLong(start),
    timeLabel: timeShort(start),
    programLabel: r.program ? PROGRAM_SHORT[r.program] : r.title,
    site: { id: r.site_id, name: r.site_name, address: r.site_address, phone: r.site_phone, hours: r.site_hours, lat: r.lat, lng: r.lng },
    organization: r.org_name,
    adminNotes: r.admin_notes,
    reminderEnabled: r.reminder_enabled,
    rescheduledFrom: r.rescheduled_from ? new Date(r.rescheduled_from).toISOString() : null,
    confirmedVia: r.confirmed_via,
    canConfirm: canManage && future && r.status === "pending",
    canReschedule: canManage && future && ["pending", "confirmed", "rescheduled"].includes(r.status),
    canCancel: canManage && future && ["pending", "confirmed", "rescheduled"].includes(r.status),
  };
}
export type AppointmentDTO = ReturnType<typeof mapAppointment>;

export async function listAppointments(user: SessionUser, subject: Subject) {
  if (!subject.isSelf && !subject.scopes.includes("appuntamenti_vedere")) throw forbidden("La delega non include gli appuntamenti.");
  const rows = await withUser(claimsFor(user), (q) => q.all<ApptRow>(`${APPT_SQL} where a.citizen_id = $1 order by a.starts_at`, [subject.citizenId]));
  return rows.map((r) => mapAppointment(r, subject));
}

export async function getAppointment(user: SessionUser, id: string, subject?: Subject) {
  const r = await withUser(claimsFor(user), (q) => q.one<ApptRow & { citizen_id: string }>(`${APPT_SQL.replace("select a.id,", "select a.citizen_id, a.id,")} where a.id = $1`, [id]));
  if (!r) throw notFound("Appuntamento");
  const sub = subject ?? (await resolveSubject(user, r.citizen_id));
  if (sub.citizenId !== r.citizen_id) throw notFound("Appuntamento");
  return { appt: mapAppointment(r, sub), citizenId: r.citizen_id, subject: sub };
}

/** Verifica che l'utente possa gestire l'appuntamento (RLS + ambito della delega) prima di passarlo agli agenti. */
export async function authorizeManage(user: SessionUser, apptId: string) {
  const { appt, subject } = await getAppointment(user, apptId);
  if (!subject.isSelf && !subject.scopes.includes("appuntamenti_gestire")) throw forbidden("La delega non consente di modificare gli appuntamenti.");
  return { appt, subject };
}

export async function alternativesFor(user: SessionUser, apptId: string, prefs: { period?: string | null; saturday?: boolean | null }) {
  const { appt } = await authorizeManage(user, apptId);
  if (!appt.canReschedule) throw badRequest("Questo appuntamento non può essere spostato.");
  return withAgent("scheduling", async (q) => {
    const ctx = await loadAppointment(q, apptId);
    return track(q, "scheduling", "cerca_disponibilita", { apptId, ...prefs }, () =>
      findAlternatives(q, ctx, { period: (prefs.period as "mattina") ?? null, saturdayOk: prefs.saturday ?? null, limit: 4 }),
    );
  });
}

// ───────────── Percorsi ─────────────
export async function listPathways(user: SessionUser, subject: Subject) {
  if (!subject.isSelf && !subject.scopes.includes("appuntamenti_vedere")) throw forbidden();
  return withUser(claimsFor(user), async (q) => {
    const paths = await q.all<{ id: string; title: string; program: string; description: string | null; assigned_by: string; status: string; created_at: string }>(
      "select id, title, program, description, assigned_by, status, created_at from care_pathways where citizen_id = $1 order by created_at",
      [subject.citizenId],
    );
    const steps = await q.all<{ id: string; pathway_id: string; position: number; kind: string; title: string; description: string | null; occurs_at: string | null; status: string; responsible: string | null; admin_info: string | null; appointment_id: string | null; document_id: string | null }>(
      "select id, pathway_id, position, kind, title, description, occurs_at, status, responsible, admin_info, appointment_id, document_id from pathway_steps where citizen_id = $1 order by pathway_id, position",
      [subject.citizenId],
    );
    const apptIds = steps.map((s) => s.appointment_id).filter(Boolean) as string[];
    const appts = apptIds.length ? await q.all<ApptRow>(`${APPT_SQL} where a.id = any($1::uuid[])`, [apptIds]) : [];
    const canDocs = subject.isSelf || subject.scopes.includes("documenti");
    const docIds = steps.map((s) => s.document_id).filter(Boolean) as string[];
    const docs = canDocs && docIds.length ? await q.all<DocRow>(`${DOC_SQL} where d.id = any($1::uuid[])`, [docIds]) : [];
    return paths.map((p) => {
      const ps = steps.filter((s) => s.pathway_id === p.id);
      const completed = ps.filter((s) => s.status === "done").length;
      return {
        id: p.id,
        title: p.title,
        program: p.program,
        description: p.description,
        assignedBy: p.assigned_by,
        status: p.status,
        progress: { completed, total: ps.length, note: "Conta solo le attività svolte, non lo stato di salute." },
        currentStepTitle: ps.find((s) => s.status === "current")?.title ?? ps.find((s) => s.status === "upcoming")?.title ?? null,
        steps: ps.map((s) => {
          const ap = appts.find((a) => a.id === s.appointment_id);
          const doc = docs.find((d) => d.id === s.document_id);
          const apDto = ap ? mapAppointment(ap, subject) : null;
          const actions: { kind: string; label: string }[] = [];
          if (apDto?.canConfirm) actions.push({ kind: "confirm", label: "Conferma" });
          if (apDto?.canReschedule) actions.push({ kind: "reschedule", label: "Cambia data" });
          if (apDto && apDto.status !== "cancelled") actions.push({ kind: "directions", label: "Indicazioni" }, { kind: "calendar", label: "Aggiungi al calendario" });
          if (doc) actions.push({ kind: "document", label: "Apri documento" });
          if (s.kind === "controllo" && s.status === "upcoming") actions.push({ kind: "contact", label: "Contatta la struttura" });
          return {
            id: s.id,
            position: s.position,
            kind: s.kind,
            title: s.title,
            description: s.description,
            occursAt: s.occurs_at ? new Date(s.occurs_at).toISOString() : null,
            dateLabel: s.occurs_at ? dayLong(s.occurs_at) : null,
            status: s.status,
            responsible: s.responsible,
            adminInfo: s.admin_info,
            appointment: apDto,
            document: doc ? mapDoc(doc) : null,
            actions,
          };
        }),
      };
    });
  });
}

// ───────────── Documenti (schema clinico, accesso esplicito) ─────────────
type DocRow = { id: string; title: string; kind: string; is_clinical: boolean; issuer: string; shared_by: string; shared_at: string; pathway_title: string | null; synthetic: boolean; body?: string };
const DOC_SQL = `select d.id, d.title, d.kind, d.is_clinical, d.issuer, d.shared_by, d.shared_at, d.synthetic, cp.title as pathway_title
  from clinical.documents d left join care_pathways cp on cp.id = d.pathway_id`;
const DOC_KIND: Record<string, string> = { referto: "Referto", lettera: "Lettera", comunicazione: "Comunicazione", informativa: "Informativa", promemoria: "Promemoria" };

function mapDoc(d: DocRow) {
  return {
    id: d.id,
    title: d.title,
    kind: d.kind,
    kindLabel: DOC_KIND[d.kind] ?? d.kind,
    isClinical: d.is_clinical,
    issuer: d.issuer,
    sharedBy: d.shared_by,
    sharedAt: new Date(d.shared_at).toISOString(),
    sharedAtLabel: dayLong(d.shared_at),
    pathwayTitle: d.pathway_title,
    synthetic: d.synthetic,
    notice: "Documento sintetico dimostrativo. Aida non interpreta i documenti: per il contenuto rivolgiti al medico.",
  };
}

export async function listDocuments(user: SessionUser, subject: Subject) {
  if (!subject.isSelf && !subject.scopes.includes("documenti")) throw forbidden("La delega non include i documenti.");
  const rows = await withUser(claimsFor(user), (q) => q.all<DocRow>(`${DOC_SQL} where d.citizen_id = $1 order by d.shared_at desc`, [subject.citizenId]));
  return rows.map(mapDoc);
}

export async function getDocument(user: SessionUser, id: string) {
  const r = await withUser(claimsFor(user), (q) => q.one<DocRow & { body: string }>(`${DOC_SQL.replace("select d.id,", "select d.body, d.id,")} where d.id = $1`, [id]));
  if (!r) throw notFound("Documento");
  return { ...mapDoc(r), body: r.body };
}

// ───────────── Oggi ─────────────
export async function today(user: SessionUser, subject: Subject) {
  const appts = subject.isSelf || subject.scopes.includes("appuntamenti_vedere") ? await listAppointments(user, subject) : [];
  const upcoming = appts.filter((a) => new Date(a.startsAt) > new Date() && a.status !== "cancelled");
  const next = upcoming[0] ?? null;
  const pathways = subject.isSelf || subject.scopes.includes("appuntamenti_vedere") ? await listPathways(user, subject) : [];
  const extra = await withUser(claimsFor(user), async (q) => {
    const notifications = await q.all<{ id: string; kind: string; title: string; body: string; created_at: string; read_at: string | null }>(
      "select id, kind, title, body, created_at, read_at from notifications where user_id = $1 and (citizen_id = $2 or citizen_id is null) order by created_at desc limit 6",
      [user.id, subject.citizenId],
    );
    const m = await q.one<{ association_id: string; name: string }>(
      "select m.association_id, a.name from association_memberships m join associations a on a.id = m.association_id where m.citizen_id = $1 and m.status = 'active' limit 1",
      [subject.citizenId],
    );
    let association = null;
    if (m) {
      const post = await q.one<{ title: string; body: string; published_at: string }>("select title, body, published_at from association_posts where association_id = $1 order by published_at desc limit 1", [m.association_id]);
      const act = await q.one<{ id: string; title: string; starts_at: string; location: string; kind: string }>("select id, title, starts_at, location, kind from association_activities where association_id = $1 and published and starts_at > now() order by starts_at limit 1", [m.association_id]);
      association = {
        id: m.association_id,
        name: m.name,
        latestPost: post ? { title: post.title, body: post.body, publishedAt: new Date(post.published_at).toISOString() } : null,
        nextActivity: act ? { id: act.id, title: act.title, startsAt: new Date(act.starts_at).toISOString(), dateLabel: whenLong(act.starts_at), location: act.location, kind: act.kind } : null,
      };
    }
    const docs = subject.isSelf || subject.scopes.includes("documenti") ? await q.all<DocRow>(`${DOC_SQL} where d.citizen_id = $1 and d.shared_at > now() - interval '14 days' order by d.shared_at desc limit 3`, [subject.citizenId]) : [];
    const first = await q.one<{ first_name: string }>("select first_name from citizens where id = $1", [user.citizenId ?? subject.citizenId]);
    return { notifications, association, docs, first };
  });
  const tasks: { id: string; kind: string; title: string; detail: string; appointmentId?: string; actionLabel: string }[] = [];
  if (next?.canConfirm) tasks.push({ id: `confirm-${next.id}`, kind: "confirm", title: "Conferma la tua presenza", detail: `${next.title}, ${next.dateLabel} alle ${next.timeLabel}`, appointmentId: next.id, actionLabel: "Conferma" });
  if (next && next.status !== "pending") tasks.push({ id: `bring-${next.id}`, kind: "bring", title: "Cosa portare", detail: next.adminNotes ?? "Tessera sanitaria", appointmentId: next.id, actionLabel: "Vedi" });
  if (next && !next.reminderEnabled) tasks.push({ id: `rem-${next.id}`, kind: "reminder", title: "Attiva il promemoria", detail: "Ti avvisiamo il giorno prima.", appointmentId: next.id, actionLabel: "Attiva" });
  const h = new Date().toLocaleString("it-IT", { hour: "numeric", hour12: false, timeZone: "Europe/Rome" });
  const hour = Number(h);
  const salute = hour < 13 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";
  return {
    greeting: `${salute}, ${extra.first?.first_name ?? user.displayName.split(" ")[0]}`,
    dateLabel: dayLong(new Date()),
    subject: { citizenId: subject.citizenId, name: subject.name, isSelf: subject.isSelf },
    nextAppointment: next,
    tasks,
    pathways: pathways.map((p) => ({ id: p.id, title: p.title, program: p.program, completedSteps: p.progress.completed, totalSteps: p.progress.total, currentStepTitle: p.currentStepTitle, status: p.status })),
    updates: extra.notifications.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, createdAt: new Date(n.created_at).toISOString(), read: Boolean(n.read_at) })),
    association: extra.association,
    newDocuments: extra.docs.map(mapDoc),
    suggestions: next
      ? ["Quando ho il prossimo appuntamento?", "Dove devo andare?", "Quali documenti devo portare?", "Posso spostare la visita?"]
      : ["Come posso contattare la mia associazione?", "Come funziona lo screening?"],
  };
}

// ───────────── Associazione ─────────────
export async function associationView(user: SessionUser, subject: Subject) {
  await ensureDemoCampaigns();
  return withUser(claimsFor(user), async (q) => {
    const m = await q.one<{ association_id: string; status: string; shared_scopes: string[]; linked_at: string }>(
      "select association_id, status, shared_scopes, linked_at from association_memberships where citizen_id = $1 order by (status = 'active') desc, linked_at desc limit 1",
      [subject.citizenId],
    );
    const directory = await q.all<{ id: string; name: string; description: string }>("select id, name, description from associations order by created_at, name");
    const aid = m?.association_id ?? directory[0]?.id;
    const a = aid ? await q.one<Record<string, unknown>>("select id, name, description, referent_name, referent_role, phone, email, address, hours, services from associations where id = $1", [aid]) : null;
    const activities = aid ? await q.all<{ id: string; title: string; description: string; kind: string; starts_at: string; location: string; capacity: number | null; joined: boolean }>(
      `select a.id, a.title, a.description, a.kind, a.starts_at, a.location, a.capacity,
              exists (select 1 from activity_participations p where p.activity_id = a.id and p.citizen_id = $2) as joined
       from association_activities a where a.association_id = $1 and a.published and a.starts_at > now() order by a.starts_at`,
      [aid, subject.citizenId],
    ) : [];
    const posts = aid ? await q.all<{ id: string; title: string; body: string; published_at: string }>("select id, title, body, published_at from association_posts where association_id = $1 order by published_at desc limit 5", [aid]) : [];
    const requests = await q.all<{ id: string; kind: string; message: string; status: string; created_at: string; response: string | null; assigned_to: string | null; appointment_id: string | null }>(
      "select id, kind, message, status, created_at, response, assigned_to, appointment_id from support_requests where citizen_id = $1 order by created_at desc",
      [subject.citizenId],
    );
    const campaigns = await activeCampaigns(q, m?.status === "active" ? m.association_id : null);
    return {
      campaigns,
      membership: m ? { associationId: m.association_id, status: m.status, sharedScopes: m.shared_scopes, linkedAt: new Date(m.linked_at).toISOString() } : null,
      association: a
        ? {
            id: a.id, name: a.name, description: a.description, referent: { name: a.referent_name, role: a.referent_role }, phone: a.phone, email: a.email, address: a.address, hours: a.hours,
            services: a.services, activities: activities.map((x) => ({ ...x, startsAt: new Date(x.starts_at).toISOString(), dateLabel: whenLong(x.starts_at) })),
            posts: posts.map((p) => ({ id: p.id, title: p.title, body: p.body, publishedAt: new Date(p.published_at).toISOString() })),
            officialResources: [
              { title: "Ministero della Salute · Screening oncologici", url: "https://www.salute.gov.it" },
              { title: "Osservatorio Nazionale Screening", url: "https://www.osservatorionazionalescreening.it" },
              { title: "ISS · EpiCentro", url: "https://www.epicentro.iss.it" },
            ],
          }
        : null,
      requests: requests.map((r) => ({ id: r.id, kind: r.kind, kindLabel: SUPPORT_KIND_LABEL[r.kind] ?? r.kind, message: r.message, status: r.status, statusLabel: { nuova: "Inviata", presa_in_carico: "Presa in carico", completata: "Completata", annullata: "Annullata" }[r.status] ?? r.status, createdAt: new Date(r.created_at).toISOString(), response: r.response, assignedTo: r.assigned_to, appointmentId: r.appointment_id })),
      availableScopes: ASSOCIATION_SCOPES,
      directory,
      canRequestSupport: subject.isSelf || subject.scopes.includes("supporto_richiedere"),
    };
  });
}

// ───────────── Profilo, preferenze, deleghe, consensi ─────────────
export async function profileView(user: SessionUser) {
  if (!user.citizenId) throw notFound("Profilo cittadino");
  return withUser(claimsFor(user), async (q) => {
    const c = await q.one<Record<string, string | number | null>>("select first_name, last_name, birth_year, district, mobile, landline, gp_name, pharmacy, language from citizens where id = $1", [user.citizenId]);
    const p = await q.one<Record<string, unknown>>("select preferred_channel, preferred_time_band, contact_preference, communication_needs, simplified_communication, language, do_not_contact from contact_profiles where citizen_id = $1", [user.citizenId]);
    const delegates = await q.all<{ id: string; name: string; phone: string | null; relation: string | null; scopes: string[]; status: string; created_via: string; created_at: string }>(
      "select id, name, phone, relation, scopes, status, created_via, created_at from authorized_delegates where citizen_id = $1 and status <> 'revoked' order by created_at desc",
      [user.citizenId],
    );
    const assisting = await q.all<{ id: string; citizen_id: string; first_name: string; last_name: string; scopes: string[]; relation: string | null }>(
      "select d.id, d.citizen_id, c.first_name, c.last_name, d.scopes, d.relation from authorized_delegates d join citizens c on c.id = d.citizen_id where d.delegate_user_id = $1 and d.status = 'active'",
      [user.id],
    );
    const consents = await q.all<{ id: string; subject_kind: string; subject_label: string | null; scopes: string[]; method: string; granted_at: string; revoked_at: string | null; evidence: string | null }>(
      "select id, subject_kind, subject_label, scopes, method, granted_at, revoked_at, evidence from consents where citizen_id = $1 order by granted_at desc",
      [user.citizenId],
    );
    const memberships = await q.all<{ association_id: string; name: string; status: string; shared_scopes: string[] }>(
      "select m.association_id, a.name, m.status, m.shared_scopes from association_memberships m join associations a on a.id = m.association_id where m.citizen_id = $1",
      [user.citizenId],
    );
    return {
      personal: { firstName: c?.first_name, lastName: c?.last_name, birthYear: c?.birth_year, district: c?.district, mobile: maskPhone(c?.mobile as string), landline: c?.landline ? maskPhone(c.landline as string) : null, gp: c?.gp_name, pharmacy: c?.pharmacy, email: user.email },
      preferences: {
        preferredChannel: p?.preferred_channel ?? null,
        preferredTimeBand: p?.preferred_time_band ?? null,
        contactPreference: p?.contact_preference ?? "indifferente",
        communicationNeeds: p?.communication_needs ?? [],
        simplifiedCommunication: p?.simplified_communication ?? false,
        language: p?.language ?? c?.language ?? "it",
        doNotContact: p?.do_not_contact ?? false,
      },
      delegates: delegates.map((d) => ({ id: d.id, name: d.name, phone: maskPhone(d.phone), relation: d.relation, scopes: d.scopes, status: d.status, createdVia: d.created_via, createdAt: new Date(d.created_at).toISOString() })),
      assisting: assisting.map((a) => ({ delegationId: a.id, citizenId: a.citizen_id, name: `${a.first_name} ${a.last_name}`, relation: a.relation, scopes: a.scopes })),
      consents: consents.map((x) => ({ id: x.id, kind: x.subject_kind, label: x.subject_label, scopes: x.scopes, method: x.method, grantedAt: new Date(x.granted_at).toISOString(), revokedAt: x.revoked_at ? new Date(x.revoked_at).toISOString() : null, evidence: x.evidence })),
      memberships: memberships.map((m) => ({ associationId: m.association_id, name: m.name, status: m.status, sharedScopes: m.shared_scopes })),
      delegateScopes: DELEGATE_SCOPES,
      assistance: { phone: "+39 000 000 0001", hours: "Lun–Ven 8:00–18:00", emergency: "112", note: "Per domande cliniche rivolgiti al tuo medico. In emergenza chiama il 112." },
      demoNotice: "Account dimostrativo con dati sintetici: l'abbinamento a un cittadino reale richiederebbe una procedura di identificazione verificata (non attiva nel prototipo).",
    };
  });
}

export async function subjectsFor(user: SessionUser) {
  return withUser(claimsFor(user), async (q) => {
    const self = user.citizenId ? await q.one<{ first_name: string; last_name: string }>("select first_name, last_name from citizens where id = $1", [user.citizenId]) : null;
    const others = await q.all<{ citizen_id: string; first_name: string; last_name: string; relation: string | null; scopes: string[] }>(
      "select d.citizen_id, c.first_name, c.last_name, d.relation, d.scopes from authorized_delegates d join citizens c on c.id = d.citizen_id where d.delegate_user_id = $1 and d.status = 'active'",
      [user.id],
    );
    return [
      ...(self && user.citizenId ? [{ citizenId: user.citizenId, name: `${self.first_name} ${self.last_name}`.trim(), relation: "Tu", isSelf: true, scopes: ["*"] }] : []),
      ...others.map((o) => ({ citizenId: o.citizen_id, name: `${o.first_name} ${o.last_name}`, relation: o.relation ? `Assisti come ${o.relation}` : "Persona che assisti", isSelf: false, scopes: o.scopes })),
    ];
  });
}

const BANDS = ["mattina", "pomeriggio", "sera", "dopo_18", "indifferente"];
export async function updatePreferences(user: SessionUser, p: { contactPreference?: string; preferredTimeBand?: string | null; language?: string; simplifiedCommunication?: boolean; communicationNeeds?: string[]; doNotContact?: boolean }) {
  if (!user.citizenId) throw notFound("Profilo cittadino");
  if (p.preferredTimeBand && !BANDS.includes(p.preferredTimeBand)) throw badRequest("Fascia oraria non valida.");
  if (p.contactPreference && !["telefono", "testo", "indifferente"].includes(p.contactPreference)) throw badRequest("Preferenza non valida.");
  return withAgent("memory", async (q) => {
    const before = await q.one("select contact_preference, preferred_time_band, language, simplified_communication, communication_needs, do_not_contact from contact_profiles where citizen_id = $1", [user.citizenId]);
    await q.all(
      `update contact_profiles set contact_preference = coalesce($2, contact_preference), preferred_time_band = coalesce($3, preferred_time_band), language = coalesce($4, language),
         simplified_communication = coalesce($5, simplified_communication), communication_needs = coalesce($6, communication_needs), do_not_contact = coalesce($7, do_not_contact),
         do_not_contact_reason = case when $7 = true then 'richiesta dall''app' when $7 = false then null else do_not_contact_reason end,
         updated_at = now(), updated_source = 'app' where citizen_id = $1`,
      [user.citizenId, p.contactPreference ?? null, p.preferredTimeBand ?? null, p.language ?? null, p.simplifiedCommunication ?? null, p.communicationNeeds ?? null, p.doNotContact ?? null],
    );
    await audit(q, { entity: "contact_profile", entityId: user.citizenId!, action: "preferenze_app", before, after: p, actorKind: "citizen", actorId: user.id });
    await emit(q, { type: "preferences.updated", summary: "Preferenze di comunicazione aggiornate dall'app", agents: ["navigator", "memory", "outreach"], actorKind: "citizen", actorId: user.id, citizenId: user.citizenId, payload: p });
    return { ok: true };
  });
}

export async function addDelegate(user: SessionUser, d: { name: string; phone: string; relation?: string; scopes: string[] }) {
  if (!user.citizenId) throw notFound("Profilo cittadino");
  const scopes = d.scopes.filter((s) => DELEGATE_SCOPES.some((x) => x.key === s));
  if (!scopes.length) throw badRequest("Scegli almeno un ambito della delega.");
  if (d.phone.replace(/\D/g, "").length < 9) throw badRequest("Numero di telefono non valido.");
  return withAgent("guardian", async (q) => {
    const consent = await q.one<{ id: string }>("insert into consents (citizen_id, subject_kind, subject_label, scopes, method, evidence) values ($1,'delegate',$2,$3,'app','Delega creata dall''app Aida Personal') returning id", [user.citizenId, d.name, scopes]);
    const appUser = await q.one<{ id: string }>("select u.id from app_users u join citizens c on c.id = u.citizen_id where regexp_replace(coalesce(c.mobile,''), '\\D', '', 'g') = $1 and u.id <> $2 limit 1", [d.phone.replace(/\D/g, ""), user.id]);
    const row = await q.one<{ id: string }>(
      "insert into authorized_delegates (citizen_id, delegate_user_id, name, phone, relation, scopes, status, consent_id, link_code, created_via) values ($1,$2,$3,$4,$5,$6,'active',$7,$8,'app') returning id",
      [user.citizenId, appUser?.id ?? null, d.name, d.phone, d.relation ?? null, scopes, consent!.id, linkCode()],
    );
    await q.all("update consents set subject_id = $2 where id = $1", [consent!.id, row!.id]);
    await audit(q, { entity: "authorized_delegate", entityId: row!.id, action: "crea", after: { name: d.name, scopes }, actorKind: "citizen", actorId: user.id });
    await emit(q, { type: "delegate.added", summary: `Nuovo delegato autorizzato dall'app (${scopes.length} ambiti)`, agents: ["navigator", "guardian"], actorKind: "citizen", actorId: user.id, citizenId: user.citizenId });
    return { id: row!.id };
  });
}

export async function revokeDelegate(user: SessionUser, id: string) {
  const own = await withUser(claimsFor(user), (q) => q.one<{ id: string; citizen_id: string }>("select id, citizen_id from authorized_delegates where id = $1", [id]));
  if (!own || own.citizen_id !== user.citizenId) throw notFound("Delega");
  return withAgent("guardian", async (q) => {
    await q.all("update authorized_delegates set status = 'revoked', revoked_at = now() where id = $1", [id]);
    await q.all("update consents set revoked_at = now() where subject_kind = 'delegate' and subject_id = $1 and revoked_at is null", [id]);
    await audit(q, { entity: "authorized_delegate", entityId: id, action: "revoca", actorKind: "citizen", actorId: user.id });
    await emit(q, { type: "delegate.revoked", summary: "Delega revocata dall'app: accesso del delegato chiuso immediatamente", agents: ["guardian"], actorKind: "citizen", actorId: user.id, citizenId: user.citizenId });
    return { revoked: true };
  });
}

export async function revokeConsent(user: SessionUser, id: string) {
  const c = await withUser(claimsFor(user), (q) => q.one<{ id: string; citizen_id: string; subject_kind: string; subject_id: string | null }>("select id, citizen_id, subject_kind, subject_id from consents where id = $1", [id]));
  if (!c || c.citizen_id !== user.citizenId) throw notFound("Consenso");
  return withAgent("guardian", async (q) => {
    await q.all("update consents set revoked_at = now() where id = $1 and revoked_at is null", [id]);
    if (c.subject_kind === "association" && c.subject_id) await q.all("update association_memberships set status='revoked', revoked_at=now(), shared_scopes='{}' where citizen_id=$1 and association_id=$2", [user.citizenId, c.subject_id]);
    if (c.subject_kind === "delegate" && c.subject_id) await q.all("update authorized_delegates set status='revoked', revoked_at=now() where id=$1", [c.subject_id]);
    await audit(q, { entity: "consent", entityId: id, action: "revoca", actorKind: "citizen", actorId: user.id });
    await emit(q, { type: "consent.revoked", summary: "Consenso revocato dall'app", agents: ["guardian"], actorKind: "citizen", actorId: user.id, citizenId: user.citizenId, payload: { kind: c.subject_kind } });
    return { revoked: true };
  });
}

// ───────────── Notifiche e sincronizzazione ─────────────
export async function notificationsFor(user: SessionUser) {
  return withUser(claimsFor(user), async (q) => {
    const items = await q.all<{ id: string; kind: string; title: string; body: string; lock_screen_text: string; created_at: string; read_at: string | null; citizen_id: string | null; ref_type: string | null; ref_id: string | null }>(
      "select id, kind, title, body, lock_screen_text, created_at, read_at, citizen_id, ref_type, ref_id from notifications where user_id = $1 order by created_at desc limit 50",
      [user.id],
    );
    return {
      unread: items.filter((i) => !i.read_at).length,
      items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, lockScreenText: n.lock_screen_text, createdAt: new Date(n.created_at).toISOString(), read: Boolean(n.read_at), citizenId: n.citizen_id, refType: n.ref_type, refId: n.ref_id })),
    };
  });
}

export async function markNotificationsRead(user: SessionUser, id?: string) {
  await withAgent("navigator", (q) =>
    id ? q.all("update notifications set read_at = now() where id = $1 and user_id = $2", [id, user.id]) : q.all("update notifications set read_at = now() where user_id = $1 and read_at is null", [user.id]),
  );
  return { ok: true };
}

/** Polling leggero per la continuità multicanale: nuove notifiche e "versione" dei dati dell'utente. */
export async function sync(user: SessionUser, since?: string | null) {
  return withUser(claimsFor(user), async (q) => {
    const sinceTs = since && !Number.isNaN(Date.parse(since)) ? since : new Date(Date.now() - 60_000).toISOString();
    const fresh = await q.all<{ id: string; kind: string; title: string; body: string; lock_screen_text: string; created_at: string; citizen_id: string | null }>(
      "select id, kind, title, body, lock_screen_text, created_at, citizen_id from notifications where user_id = $1 and created_at > $2 order by created_at",
      [user.id, sinceTs],
    );
    const v = await q.one<{ v: string | null }>(
      `select max(ts)::text as v from (
         select max(a.updated_at) ts from appointments a where a.citizen_id = $1 or a.citizen_id in (select citizen_id from authorized_delegates where delegate_user_id = $2 and status = 'active')
         union all select max(updated_at) from pathway_steps where citizen_id = $1 or citizen_id in (select citizen_id from authorized_delegates where delegate_user_id = $2 and status = 'active')
         union all select max(updated_at) from support_requests where citizen_id = $1 or citizen_id in (select citizen_id from authorized_delegates where delegate_user_id = $2 and status = 'active')
         union all select max(created_at) from authorized_delegates where delegate_user_id = $2
       ) x`,
      [user.citizenId, user.id],
    );
    return {
      serverTime: new Date().toISOString(),
      dataVersion: v?.v ?? "0",
      notifications: fresh.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, lockScreenText: n.lock_screen_text, createdAt: new Date(n.created_at).toISOString(), citizenId: n.citizen_id })),
    };
  });
}

export async function calendarIcs(user: SessionUser, apptId: string) {
  const { appt } = await getAppointment(user, apptId);
  const fmt = (d: string) => d.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Aida//Prototipo//IT", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${appt.id}@aida.demo`, `DTSTAMP:${fmt(new Date().toISOString())}`, `DTSTART:${fmt(appt.startsAt)}`, `DTEND:${fmt(appt.endsAt)}`,
    `SUMMARY:Appuntamento di prevenzione`, `LOCATION:${appt.site.name}\\, ${appt.site.address.replace(/,/g, "\\,")}`,
    `DESCRIPTION:Porta la tessera sanitaria. Per cambiare data usa l'app Aida.`, "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:Promemoria Aida", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

void ((q: Q) => q);
