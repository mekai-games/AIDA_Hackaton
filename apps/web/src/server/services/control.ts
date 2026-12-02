import "server-only";
import { claimsFor, type SessionUser } from "../auth";
import { type Q, withAgent, withUser } from "../db";
import { forbidden, notFound } from "../errors";
import { audit, emit } from "../events";
import { AGENTS } from "../agents/registry";
import { addDays, dayLong, dayShort, linkCode, maskPhone, PROGRAM_SHORT, romeParts, startOfRomeDay, timeShort, whenLong } from "../util";
import { CHANNEL_LABEL, computeNextContact } from "./outreach";
import { applyFact } from "../agents/memory";

/** Read model del Control Center. Ogni lettura con le claim dell'operatore → RLS limita all'ente. */

export const INVITATION_STATUS_LABEL: Record<string, string> = {
  inviato: "Inviato", raggiunta: "Raggiunta", confermato: "Confermato", spostato: "Spostato", rifiutato: "Rifiutato",
  gia_fatto: "Già fatto", irraggiungibile: "Irraggiungibile", presentata: "Presentata", disdetto: "Disdetto",
};

const u = (user: SessionUser) => claimsFor(user);

export async function overview(user: SessionUser, campaignId?: string | null) {
  return withUser(u(user), async (q) => {
    const campaigns = await q.all<{ id: string; name: string; program: string; status: string; starts_on: string; ends_on: string; district: string | null; total: number; reached: number; confirmed: number; presented: number }>(
      `select c.id, c.name, c.program, c.status, c.starts_on, c.ends_on, c.district,
              count(i.id)::int total,
              count(i.id) filter (where i.status not in ('inviato','irraggiungibile'))::int reached,
              count(i.id) filter (where i.status in ('confermato','spostato','presentata'))::int confirmed,
              count(i.id) filter (where i.status = 'presentata')::int presented
       from prevention_campaigns c left join invitations i on i.campaign_id = c.id
       group by c.id order by (c.status = 'active') desc, c.starts_on desc`,
    );
    const scope = campaignId ? [campaignId] : campaigns.filter((c) => c.status === "active").map((c) => c.id);
    const k = await q.one<{ sent: number; reached: number; confirmed: number; presented: number; refused: number; unreachable: number; done_elsewhere: number }>(
      `select count(*)::int sent,
              count(*) filter (where status not in ('inviato','irraggiungibile'))::int reached,
              count(*) filter (where status in ('confermato','spostato','presentata'))::int confirmed,
              count(*) filter (where status = 'presentata')::int presented,
              count(*) filter (where status = 'rifiutato')::int refused,
              count(*) filter (where status = 'irraggiungibile')::int unreachable,
              count(*) filter (where status = 'gia_fatto')::int done_elsewhere
       from invitations where campaign_id = any($1::uuid[])`,
      [scope],
    );
    const series = await q.all<{ day: string; confirmed: number; reached: number }>(
      `with days as (select generate_series(date_trunc('day', now() - interval '27 days'), date_trunc('day', now()), interval '1 day') d)
       select to_char(d, 'YYYY-MM-DD') as day,
         (select count(*)::int from appointments a join invitations i on i.id = a.invitation_id where i.campaign_id = any($1::uuid[]) and a.confirmed_at >= d and a.confirmed_at < d + interval '1 day') confirmed,
         (select count(distinct e.citizen_id)::int from contact_events e where e.campaign_id = any($1::uuid[]) and e.outcome = 'risposto' and e.occurred_at >= d and e.occurred_at < d + interval '1 day') reached
       from days order by d`,
      [scope],
    );
    const channels = await q.all<{ channel: string; attempts: number; answered: number }>(
      `select channel, count(*)::int attempts, count(*) filter (where outcome in ('risposto','letto') or (channel = 'lettera' and outcome = 'consegnato'))::int answered
       from contact_events where campaign_id = any($1::uuid[]) and direction = 'out' and outcome not in ('bloccato') group by channel order by attempts desc`,
      [scope],
    );
    const barriers = await q.all<{ key: string; name: string; n: number }>(
      `select bc.key, bc.name, count(b.id)::int n from barrier_categories bc left join barriers b on b.category_key = bc.key and b.campaign_id = any($1::uuid[]) group by bc.key, bc.name order by n desc`,
      [scope],
    );
    const byDistrict = await q.all<{ district: string; key: string; n: number }>(
      "select district, category_key as key, count(*)::int n from barriers where campaign_id = any($1::uuid[]) group by district, category_key",
      [scope],
    );
    const activity = await q.all<{ id: string; agent_key: string; kind: string; status: string; started_at: string }>(
      "select id, agent_key, kind, status, started_at from agent_tasks order by started_at desc limit 14",
    );
    const interventions = await q.all<{ id: string; kind: string; priority: string; reason: string; status: string; created_at: string; created_by: string; citizen_id: string | null; first_name: string | null; last_name: string | null }>(
      `select h.id, h.kind, h.priority, h.reason, h.status, h.created_at, h.created_by, h.citizen_id, c.first_name, c.last_name
       from human_interventions h left join citizens c on c.id = h.citizen_id where h.status <> 'done' order by (h.priority = 'alta') desc, h.created_at desc limit 8`,
    );
    const events = await q.all<{ id: number; type: string; summary: string; agents: string[]; origin: string; created_at: string }>(
      "select id, type, summary, agents, origin, created_at from system_events order by id desc limit 10",
    );
    return {
      generatedAt: new Date().toISOString(),
      scope: { campaignIds: scope, label: campaignId ? campaigns.find((c) => c.id === campaignId)?.name ?? "Campagna" : "Campagne attive" },
      kpis: { ...k! },
      funnel: [
        { key: "sent", label: "Inviti inviati", value: k!.sent },
        { key: "reached", label: "Persone raggiunte", value: k!.reached },
        { key: "confirmed", label: "Appuntamenti confermati", value: k!.confirmed },
        { key: "presented", label: "Persone presentate", value: k!.presented },
      ],
      series,
      channels: channels.map((c) => ({ ...c, label: CHANNEL_LABEL[c.channel] ?? c.channel, rate: c.attempts ? c.answered / c.attempts : 0 })),
      barriers,
      barriersByDistrict: byDistrict,
      campaigns: campaigns.map((c) => ({ ...c, programLabel: PROGRAM_SHORT[c.program] ?? c.program })),
      activity: activity.map((a) => ({ ...a, agentName: AGENTS.find((x) => x.key === a.agent_key)?.name ?? a.agent_key, startedAt: new Date(a.started_at).toISOString() })),
      interventions: interventions.map((h) => ({ ...h, citizenName: h.first_name ? `${h.first_name} ${h.last_name}` : null, createdAt: new Date(h.created_at).toISOString() })),
      events: events.map((e) => ({ ...e, createdAt: new Date(e.created_at).toISOString() })),
      dataNotice: "Dati sintetici dimostrativi: 200 persone inventate, nessun dato sanitario reale.",
      toReach: (k!.sent - k!.reached) as number,
      needsYou: await needsYou(q),
      readyToContact: await readyToContact(q, scope),
      aidaNow: await aidaNow(q),
    };
  });
}

// ───────────── "Oggi": cosa richiede una persona, chi contattare, cosa fa Aida ─────────────
const FIELD_LABEL: Record<string, string> = { fascia_oraria: "fascia oraria", canale_preferito: "canale preferito", lingua: "lingua", esigenza_comunicazione: "esigenza di comunicazione", delegato: "delegato", barriera: "barriera", recapito: "recapito" };

export interface NeedItem { kind: "intervento" | "fatto" | "proposta"; id: string; sub: string; text: string; quote?: string | null; citizenId: string | null; citizenName: string | null; at: string; priority: "normale" | "alta" }

async function needsYou(q: Q): Promise<NeedItem[]> {
  const h = await q.all<{ id: string; kind: string; priority: "normale" | "alta"; reason: string; created_at: string; citizen_id: string | null; first_name: string | null; last_name: string | null }>(
    `select h.id, h.kind, h.priority, h.reason, h.created_at, h.citizen_id, c.first_name, c.last_name
     from human_interventions h left join citizens c on c.id = h.citizen_id where h.status <> 'done' order by (h.priority = 'alta') desc, h.created_at desc limit 12`,
  );
  const f = await q.all<{ id: string; field: string; value: string; source_quote: string; created_at: string; citizen_id: string; first_name: string; last_name: string }>(
    `select f.id, f.field, f.value, f.source_quote, f.created_at, f.citizen_id, c.first_name, c.last_name
     from extracted_facts f join citizens c on c.id = f.citizen_id where f.status = 'pending' order by f.created_at desc limit 8`,
  );
  const pr = await q.all<{ id: string; name: string; people_count: number; created_at: string }>("select id, name, people_count, created_at from category_proposals where status = 'pending' order by created_at desc limit 3");
  const name = (a: string | null, b: string | null) => (a ? `${a} ${b}` : null);
  const sentence = (kind: string, who: string | null, reason: string) =>
    ({
      richiamata: `${who ?? "Una persona"} vuole parlare con un operatore.`,
      irraggiungibile: `${who ?? "Una persona"}: nessuna risposta dopo tutti i tentativi.`,
      accompagnamento: `${who ?? "Una persona"} chiede un accompagnamento.`,
      clinica: `${who ?? "Una persona"}: possibile emergenza segnalata durante la chiamata.`,
    })[kind] ?? reason;
  return [
    ...h.map((x) => ({ kind: "intervento" as const, id: x.id, sub: x.kind, text: sentence(x.kind, name(x.first_name, x.last_name), x.reason), citizenId: x.citizen_id, citizenName: name(x.first_name, x.last_name), at: new Date(x.created_at).toISOString(), priority: x.priority })),
    ...f.map((x) => ({ kind: "fatto" as const, id: x.id, sub: x.field, text: `${x.first_name} ${x.last_name}: confermi ${FIELD_LABEL[x.field] ?? x.field} «${x.value}»?`, quote: x.source_quote, citizenId: x.citizen_id, citizenName: `${x.first_name} ${x.last_name}`, at: new Date(x.created_at).toISOString(), priority: "normale" as const })),
    ...pr.map((x) => ({ kind: "proposta" as const, id: x.id, sub: "categoria", text: `Aida propone una nuova categoria di barriera: «${x.name}» (${x.people_count} persone).`, citizenId: null, citizenName: null, at: new Date(x.created_at).toISOString(), priority: "normale" as const })),
  ].sort((a, b) => (a.priority === b.priority ? b.at.localeCompare(a.at) : a.priority === "alta" ? -1 : 1));
}

async function readyToContact(q: Q, scope: string[]) {
  const rows = await q.all<{ id: string; citizen_id: string; first_name: string; last_name: string; birth_year: number; district: string; status: string; letter_status: string; demo_key: string | null }>(
    `select i.id, i.citizen_id, c.first_name, c.last_name, c.birth_year, c.district, i.status, i.letter_status, c.demo_key
     from invitations i join citizens c on c.id = i.citizen_id
     where i.campaign_id = any($1::uuid[]) and i.status = 'inviato'
     order by (c.demo_key is null), i.invited_at limit 18`,
    [scope],
  );
  const year = new Date().getFullYear();
  const out = [];
  let total = 0;
  for (const r of rows) {
    const n = await computeNextContact(q, r.citizen_id, r.id);
    if (n.status !== "contattare" || !n.channel) continue;
    total++;
    if (out.length < 5) out.push({ invitationId: r.id, citizenId: r.citizen_id, name: `${r.first_name} ${r.last_name}`, sub: `${year - r.birth_year} anni · ${r.district}`, status: r.status, letterReturned: r.letter_status === "restituita", channel: n.channel, headline: n.headline, demo: r.demo_key });
  }
  return { items: out, sampled: rows.length, ready: total };
}

const MEANINGFUL = ["appointment.confirmed", "appointment.rescheduled", "appointment.cancelled", "appointment.completed", "barrier.recorded", "delegate.added", "sms.sent", "call.started", "call.ended", "support.requested", "support.updated", "fact.extracted", "intervention.created", "association.linked", "category.approved", "guardian.blocked", "guardian.clinical", "link.opened", "insight.proposals", "invitation.done_elsewhere", "preferences.updated"];

export async function aidaNow(q: Q) {
  const call = await q.one<{ id: string; started_at: string; first_name: string; last_name: string; citizen_id: string }>(
    `select ce.id, vs.started_at, c.first_name, c.last_name, c.id as citizen_id
     from voice_sessions vs join contact_events ce on ce.id = vs.contact_event_id join citizens c on c.id = ce.citizen_id
     where vs.state in ('in_corso','squilla') and vs.started_at > now() - interval '20 minutes' order by vs.started_at desc limit 1`,
  );
  const recent = await q.all<{ id: number; type: string; summary: string; created_at: string; citizen_id: string | null; origin: string }>(
    "select id, type, summary, created_at, citizen_id, origin from system_events where origin <> 'synthetic' and type = any($1::text[]) order by id desc limit 6",
    [MEANINGFUL],
  );
  const open = await q.one<{ n: number }>("select (select count(*) from human_interventions where status <> 'done')::int + (select count(*) from extracted_facts where status = 'pending')::int + (select count(*) from category_proposals where status = 'pending')::int as n");
  return {
    state: call ? ("comunicazione" as const) : ("riposo" as const),
    sentence: call ? `Sta parlando con ${call.first_name} ${call.last_name.charAt(0)}.` : "In ascolto",
    since: call ? new Date(call.started_at).toISOString() : null,
    callId: call?.id ?? null,
    citizenId: call?.citizen_id ?? null,
    lastAt: recent[0] ? new Date(recent[0].created_at).toISOString() : null,
    needsYou: open?.n ?? 0,
    recent: recent.map((e) => ({ id: Number(e.id), type: e.type, text: e.summary, at: new Date(e.created_at).toISOString(), citizenId: e.citizen_id, simulated: e.origin === "simulated" })),
    simulatedChannels: true,
  };
}

export async function presence(user: SessionUser) {
  return withUser(u(user), (q) => aidaNow(q));
}

/** Sessioni registrate (una telefonata, un flusso) da rivedere passo per passo in "Dal vivo". */
export async function listSessions(user: SessionUser) {
  return withUser(u(user), async (q) => {
    const rows = await q.all<{ correlation_id: string; started: string; ended: string; n: number; first_summary: string; first_type: string; citizen_id: string | null; origin: string }>(
      `select correlation_id, min(created_at) as started, max(created_at) as ended, count(*)::int n,
              (array_agg(summary order by id))[1] as first_summary, (array_agg(type order by id))[1] as first_type, max(citizen_id::text) as citizen_id, max(origin) as origin
       from system_events where correlation_id is not null group by correlation_id having count(*) > 1 order by min(created_at) desc limit 12`,
    );
    return rows.map((r) => ({ id: r.correlation_id, startedAt: new Date(r.started).toISOString(), endedAt: new Date(r.ended).toISOString(), events: r.n, label: r.first_summary, type: r.first_type, citizenId: r.citizen_id, simulated: r.origin === "simulated" }));
  });
}

export const BUCKETS: Record<string, string[]> = {
  da_raggiungere: ["inviato", "irraggiungibile"],
  in_attesa: ["raggiunta"],
  confermate: ["confermato", "spostato"],
  chiuse: ["presentata", "rifiutato", "gia_fatto", "disdetto"],
};

export async function listInvitations(user: SessionUser, f: { bucket?: string | null; campaignId?: string | null; status?: string | null; district?: string | null; channel?: string | null; q?: string | null; sort?: string | null; page?: number; pageSize?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const size = Math.min(100, Math.max(10, f.pageSize ?? 50));
  const order = { nome: "c.last_name, c.first_name", stato: "i.status, c.last_name", appuntamento: "a.starts_at nulls last", contatto: "i.last_contact_at desc nulls last", eta: "c.birth_year" }[f.sort ?? ""] ?? "(c.demo_key is null), (i.status = 'irraggiungibile'), i.last_contact_at desc nulls last, c.last_name";
  return withUser(u(user), async (q) => {
    const where: string[] = ["true"];
    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    if (f.campaignId) where.push(`i.campaign_id = ${p(f.campaignId)}`);
    else where.push("pc.status = 'active'");
    if (f.status) where.push(`i.status = ${p(f.status)}`);
    if (f.bucket && BUCKETS[f.bucket]) where.push(`i.status = any(${p(BUCKETS[f.bucket])}::text[])`);
    if (f.district) where.push(`c.district = ${p(f.district)}`);
    if (f.q) where.push(`(c.first_name || ' ' || c.last_name) ilike ${p(`%${f.q}%`)}`);
    if (f.channel) where.push(`le.channel = ${p(f.channel)}`);
    const base = `from invitations i join citizens c on c.id = i.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id
      left join lateral (select a.starts_at, a.status, s.name as site from appointments a join sites s on s.id = a.site_id where a.invitation_id = i.id order by a.created_at desc limit 1) a on true
      left join lateral (select e.channel, e.outcome, e.occurred_at from contact_events e where e.invitation_id = i.id order by e.occurred_at desc limit 1) le on true
      where ${where.join(" and ")}`;
    const total = await q.one<{ n: number }>(`select count(*)::int n ${base}`, params);
    const rows = await q.all<Record<string, unknown>>(
      `select i.id, i.status, i.letter_status, i.last_contact_at, c.id as citizen_id, c.first_name, c.last_name, c.birth_year, c.district, c.mobile is not null as has_mobile, c.landline is not null as has_landline, c.language, c.demo_key,
              pc.name as campaign, pc.program, a.starts_at, a.status as appt_status, a.site, le.channel as last_channel, le.outcome as last_outcome, le.occurred_at as last_at
       ${base} order by ${order} limit ${size} offset ${(page - 1) * size}`,
      params,
    );
    const counts = await q.all<{ status: string; n: number }>(
      `select i.status, count(*)::int n from invitations i join prevention_campaigns pc on pc.id = i.campaign_id where ${f.campaignId ? "i.campaign_id = $1" : "pc.status = 'active'"} group by i.status`,
      f.campaignId ? [f.campaignId] : [],
    );
    const year = new Date().getFullYear();
    const sc = Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number>;
    // Prossimo passo consigliato (stessa logica spiegabile della scheda) solo dove serve agire.
    const next = new Map<string, { headline: string; channel: string | null; status: string }>();
    for (const r of rows) {
      if (!["inviato", "raggiunta", "irraggiungibile"].includes(r.status as string)) continue;
      const n = await computeNextContact(q, r.citizen_id as string, r.id as string);
      next.set(r.id as string, { headline: n.headline, channel: n.channel, status: n.status });
    }
    return {
      total: total?.n ?? 0,
      page,
      pageSize: size,
      bucketCounts: Object.fromEntries(Object.entries(BUCKETS).map(([k, v]) => [k, v.reduce((a, s2) => a + (sc[s2] ?? 0), 0)])),
      statusCounts: sc,
      items: rows.map((r) => ({
        id: r.id,
        citizenId: r.citizen_id,
        name: `${r.first_name} ${r.last_name}`,
        age: year - Number(r.birth_year),
        district: r.district,
        phone: r.has_mobile ? "cellulare" : r.has_landline ? "solo fisso" : "nessuno",
        language: r.language,
        demo: r.demo_key,
        status: r.status,
        statusLabel: INVITATION_STATUS_LABEL[r.status as string],
        letterReturned: r.letter_status === "restituita",
        campaign: r.campaign,
        program: r.program,
        appointment: r.starts_at ? { startsAt: new Date(r.starts_at as string).toISOString(), label: `${dayShort(r.starts_at as string)} ${timeShort(r.starts_at as string)}`, site: r.site, status: r.appt_status } : null,
        next: next.get(r.id as string) ?? null,
        hasMobile: Boolean(r.has_mobile),
        lastContact: r.last_channel ? { channel: r.last_channel, channelLabel: CHANNEL_LABEL[r.last_channel as string] ?? r.last_channel, outcome: r.last_outcome, at: new Date(r.last_at as string).toISOString() } : null,
      })),
    };
  });
}

export async function citizenPanel(user: SessionUser, citizenId: string) {
  return withUser(u(user), async (q) => {
    const c = await q.one<Record<string, unknown>>(
      "select id, first_name, last_name, sex, birth_year, district, landline, mobile, language, gp_name, pharmacy, reference_contact_name, reference_contact_phone, reference_contact_relation, address_status, demo_key from citizens where id = $1",
      [citizenId],
    );
    if (!c) throw notFound("Persona");
    const profile = await q.one<Record<string, unknown>>("select * from contact_profiles where citizen_id = $1", [citizenId]);
    const invitations = await q.all<Record<string, unknown>>(
      `select i.id, i.status, i.letter_status, i.invited_at, i.link_code, pc.name as campaign, pc.program, pc.id as campaign_id from invitations i join prevention_campaigns pc on pc.id = i.campaign_id where i.citizen_id = $1 order by i.invited_at desc`,
      [citizenId],
    );
    const appts = await q.all<Record<string, unknown>>(
      "select a.id, a.title, a.status, a.starts_at, a.confirmed_via, a.rescheduled_from, s.name as site, s.address from appointments a join sites s on s.id = a.site_id where a.citizen_id = $1 order by a.starts_at desc",
      [citizenId],
    );
    const contacts = await q.all<Record<string, unknown>>(
      "select id, channel, direction, occurred_at, outcome, duration_s, summary, origin, transcript, meta from contact_events where citizen_id = $1 order by occurred_at desc limit 40",
      [citizenId],
    );
    const facts = await q.all<Record<string, unknown>>(
      "select f.id, f.field, f.value, f.source_quote, f.confidence, f.status, f.sensitive, f.extracted_by, f.created_at, e.channel, e.occurred_at from extracted_facts f left join contact_events e on e.id = f.contact_event_id where f.citizen_id = $1 order by f.created_at desc",
      [citizenId],
    );
    const barriers = await q.all<Record<string, unknown>>(
      "select b.id, b.category_key, bc.name, b.free_text, b.source, b.created_at from barriers b join barrier_categories bc on bc.key = b.category_key where b.citizen_id = $1 order by b.created_at desc",
      [citizenId],
    );
    const delegates = await q.all<Record<string, unknown>>(
      "select id, name, phone, relation, scopes, status, created_via, created_at, delegate_user_id is not null as has_app from authorized_delegates where citizen_id = $1 order by created_at desc",
      [citizenId],
    );
    const membership = await q.one<Record<string, unknown>>(
      "select m.status, m.shared_scopes, m.linked_at, a.name from association_memberships m join associations a on a.id = m.association_id where m.citizen_id = $1 and m.status = 'active' limit 1",
      [citizenId],
    );
    const pathways = await q.all<Record<string, unknown>>(
      `select p.id, p.title, p.assigned_by, p.status, (select json_agg(json_build_object('title', s.title, 'status', s.status, 'kind', s.kind) order by s.position) from pathway_steps s where s.pathway_id = p.id) as steps
       from care_pathways p where p.citizen_id = $1 and p.program in ('mammografia','cervicale')`,
      [citizenId],
    );
    const support = await q.all<Record<string, unknown>>("select id, kind, status, created_at, created_via from support_requests where citizen_id = $1 order by created_at desc", [citizenId]);
    const current = invitations.find((i) => (i as { campaign: string }).campaign && !["presentata"].includes(i.status as string)) ?? invitations[0];
    const next = await computeNextContact(q, citizenId, (current?.id as string) ?? null);
    const year = new Date().getFullYear();
    return {
      citizen: {
        id: c.id, name: `${c.first_name} ${c.last_name}`, firstName: c.first_name, age: year - Number(c.birth_year), birthYear: c.birth_year, district: c.district,
        landline: c.landline ? maskPhone(c.landline as string) : null, mobile: c.mobile ? maskPhone(c.mobile as string) : null, language: c.language, gp: c.gp_name, pharmacy: c.pharmacy,
        referenceContact: c.reference_contact_name ? { name: c.reference_contact_name, relation: c.reference_contact_relation, phone: maskPhone(c.reference_contact_phone as string) } : null,
        addressStatus: c.address_status, demo: c.demo_key, synthetic: true,
      },
      profile: profile
        ? { preferredChannel: profile.preferred_channel, preferredTimeBand: profile.preferred_time_band, contactPreference: profile.contact_preference, communicationNeeds: profile.communication_needs, simplifiedCommunication: profile.simplified_communication, language: profile.language, doNotContact: profile.do_not_contact, delegateName: profile.delegate_name, updatedAt: profile.updated_at, updatedSource: profile.updated_source }
        : null,
      invitations: invitations.map((i) => ({ id: i.id, status: i.status, statusLabel: INVITATION_STATUS_LABEL[i.status as string], letterReturned: i.letter_status === "restituita", invitedAt: new Date(i.invited_at as string).toISOString(), campaign: i.campaign, program: i.program, campaignId: i.campaign_id })),
      currentInvitationId: current?.id ?? null,
      appointments: appts.map((a) => ({ id: a.id, title: a.title, status: a.status, startsAt: new Date(a.starts_at as string).toISOString(), label: whenLong(a.starts_at as string), site: a.site, address: a.address, confirmedVia: a.confirmed_via, rescheduledFrom: a.rescheduled_from ? new Date(a.rescheduled_from as string).toISOString() : null })),
      contacts: contacts.map((e) => ({ id: e.id, channel: e.channel, channelLabel: CHANNEL_LABEL[e.channel as string] ?? e.channel, direction: e.direction, at: new Date(e.occurred_at as string).toISOString(), outcome: e.outcome, durationS: e.duration_s, summary: e.summary, origin: e.origin, transcript: e.transcript, simulated: Boolean((e.meta as Record<string, unknown>)?.simulated) })),
      facts: facts.map((f) => ({ id: f.id, field: f.field, value: f.value, quote: f.source_quote, confidence: Number(f.confidence), status: f.status, sensitive: f.sensitive, extractedBy: f.extracted_by, createdAt: new Date(f.created_at as string).toISOString(), source: f.channel ? `${CHANNEL_LABEL[f.channel as string] ?? f.channel} del ${dayLong(f.occurred_at as string)}` : null })),
      barriers: barriers.map((b) => ({ id: b.id, key: b.category_key, name: b.name, text: b.free_text, source: b.source, at: new Date(b.created_at as string).toISOString() })),
      delegates: delegates.map((d) => ({ id: d.id, name: d.name, phone: maskPhone(d.phone as string), relation: d.relation, scopes: d.scopes, status: d.status, createdVia: d.created_via, hasApp: d.has_app, createdAt: new Date(d.created_at as string).toISOString() })),
      association: membership ? { name: membership.name, sharedScopes: membership.shared_scopes, linkedAt: new Date(membership.linked_at as string).toISOString() } : null,
      pathways: pathways.map((p) => ({ id: p.id, title: p.title, assignedBy: p.assigned_by, status: p.status, steps: p.steps ?? [] })),
      support: support.map((s) => ({ ...s, createdAt: new Date(s.created_at as string).toISOString() })),
      nextContact: next,
      privacyNote: "Nessun dato clinico è usato per la profilazione dei contatti. I documenti sanitari non sono visibili da questo pannello.",
    };
  });
}

export async function decideFact(user: SessionUser, factId: string, decision: "approve" | "reject") {
  const f = await withUser(u(user), (q) => q.one<{ id: string; citizen_id: string; field: string; value: string; status: string }>("select id, citizen_id, field, value, status from extracted_facts where id = $1", [factId]));
  if (!f) throw notFound("Fatto");
  return withAgent("memory", async (q) => {
    await q.all("update extracted_facts set status = $2, decided_at = now(), decided_by = $3 where id = $1", [factId, decision === "approve" ? "applied" : "rejected", user.id]);
    if (decision === "approve") await applyFact(q, f.citizen_id, f.field, f.value, user.id);
    await audit(q, { entity: "extracted_fact", entityId: factId, action: decision === "approve" ? "approva" : "scarta", before: f.status, after: decision, actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    await emit(q, { type: decision === "approve" ? "fact.approved" : "fact.rejected", summary: `Operatore: fatto «${f.field.replace("_", " ")}: ${f.value}» ${decision === "approve" ? "approvato e applicato" : "scartato"}`, agents: ["memory", "guardian"], actorKind: "operator", actorId: user.id, citizenId: f.citizen_id, organizationId: user.organizationId });
    return { id: factId, status: decision === "approve" ? "applied" : "rejected" };
  });
}

export async function listAppointmentsControl(user: SessionUser, f: { status?: string | null; from?: string | null; to?: string | null; site?: string | null; campaignId?: string | null }) {
  return withUser(u(user), async (q) => {
    const from = f.from ?? startOfRomeDay(addDays(new Date(), -7)).toISOString();
    const to = f.to ?? addDays(new Date(), 28).toISOString();
    const rows = await q.all<Record<string, unknown>>(
      `select a.id, a.title, a.status, a.starts_at, a.confirmed_via, a.rescheduled_from, a.updated_at, s.id as site_id, s.name as site, c.id as citizen_id, c.first_name, c.last_name, c.district, c.demo_key
       from appointments a join sites s on s.id = a.site_id join citizens c on c.id = a.citizen_id left join invitations i on i.id = a.invitation_id
       where a.starts_at between $1 and $2 and ($3::text is null or a.status = $3) and ($4::uuid is null or s.id = $4) and ($5::uuid is null or i.campaign_id = $5)
       order by a.starts_at`,
      [from, to, f.status ?? null, f.site ?? null, f.campaignId ?? null],
    );
    const sites = await q.all<{ id: string; name: string }>("select id, name from sites order by name");
    const counts = await q.all<{ status: string; n: number }>(
      "select a.status, count(*)::int n from appointments a left join invitations i on i.id = a.invitation_id where a.starts_at between $1 and $2 and ($3::uuid is null or i.campaign_id = $3) group by a.status",
      [from, to, f.campaignId ?? null],
    );
    return {
      from, to, sites,
      statusCounts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
      items: rows.map((r) => {
        const d = new Date(r.starts_at as string);
        const p = romeParts(d);
        return { id: r.id, title: r.title, status: r.status, startsAt: d.toISOString(), day: `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`, time: timeShort(d), site: r.site, siteId: r.site_id, citizenId: r.citizen_id, name: `${r.first_name} ${r.last_name}`, district: r.district, demo: r.demo_key, confirmedVia: r.confirmed_via, rescheduledFrom: r.rescheduled_from, updatedAt: new Date(r.updated_at as string).toISOString() };
      }),
    };
  });
}

/** Vista associazione: l'operatore vede solo i propri iscritti e solo gli ambiti condivisi (filtrati dal server). */
export async function associationDashboard(user: SessionUser) {
  if (user.role === "association_operator") {
    if (!user.associationId) throw forbidden();
    const own = await withUser(u(user), (q) => q.one<Record<string, unknown>>("select id, name, description, referent_name, phone, email, hours, address, services from associations where id = $1", [user.associationId]));
    return withAgent("community", async (q) => {
      const members = await q.all<Record<string, unknown>>(
        `select m.citizen_id, m.shared_scopes, m.linked_at, c.first_name, c.last_name, c.mobile, c.landline, c.district,
                (select json_build_object('startsAt', a.starts_at, 'site', s.name) from appointments a join sites s on s.id = a.site_id where a.citizen_id = m.citizen_id and a.starts_at > now() and a.status <> 'cancelled' order by a.starts_at limit 1) as next_appt
         from association_memberships m join citizens c on c.id = m.citizen_id where m.association_id = $1 and m.status = 'active' order by m.linked_at desc`,
        [user.associationId],
      );
      const requests = await q.all<Record<string, unknown>>(
        `select r.id, r.kind, r.message, r.status, r.created_at, r.updated_at, r.assigned_to, r.response, r.created_via, r.citizen_id, c.first_name, c.last_name, r.appointment_id,
                a.starts_at as appt_at, s.name as appt_site, m.shared_scopes
         from support_requests r join citizens c on c.id = r.citizen_id left join appointments a on a.id = r.appointment_id left join sites s on s.id = a.site_id
         left join association_memberships m on m.citizen_id = r.citizen_id and m.association_id = r.association_id
         where r.association_id = $1 order by (r.status = 'nuova') desc, r.created_at desc`,
        [user.associationId],
      );
      // Eventi dell'associazione: iscritti contati sempre; nome e telefono solo con consenso all'iscrizione
      // (share_contact) o per i membri che condividono l'ambito «contatti».
      const events = await q.all<{ id: string; title: string; kind: string; status: string; starts_at: string; place_name: string; capacity: number | null; participation: string; registered: number; contacts: { name: string; phone: string | null; consented: boolean }[] | null }>(
        `select e.id, e.title, e.kind, e.status, e.starts_at, e.place_name, e.capacity, e.participation,
                (select count(*)::int from event_registrations r where r.event_id = e.id and r.status = 'attiva') as registered,
                (select json_agg(json_build_object('name', c.first_name || ' ' || c.last_name, 'phone', coalesce(c.mobile, c.landline), 'consented', r.share_contact) order by r.created_at)
                   from event_registrations r join citizens c on c.id = r.citizen_id
                   left join association_memberships m on m.citizen_id = r.citizen_id and m.association_id = $1 and m.status = 'active'
                  where r.event_id = e.id and r.status = 'attiva' and (r.share_contact or 'contatti' = any(coalesce(m.shared_scopes, '{}')))) as contacts
         from prevention_events e join associations s on s.organization_id = e.organization_id
         where s.id = $1 and e.status <> 'cancelled' and e.ends_at > now() - interval '1 day' order by e.starts_at`,
        [user.associationId],
      );
      const tasks = await q.all<Record<string, unknown>>("select id, kind, reason, status, created_at from human_interventions where association_id = $1 and status <> 'done' order by created_at desc", [user.associationId]);
      return {
        mode: "association" as const,
        association: own,
        members: members.map((m) => {
          const s = (m.shared_scopes as string[]) ?? [];
          return {
            citizenId: m.citizen_id,
            name: s.includes("contatti") ? `${m.first_name} ${m.last_name}` : "Persona iscritta",
            phone: s.includes("contatti") ? maskPhone((m.mobile ?? m.landline) as string) : null,
            district: m.district,
            sharedScopes: s,
            linkedAt: new Date(m.linked_at as string).toISOString(),
            nextAppointment: s.includes("appuntamenti") && m.next_appt ? { label: whenLong((m.next_appt as { startsAt: string }).startsAt), site: (m.next_appt as { site: string }).site } : null,
          };
        }),
        requests: requests.map((r) => {
          const s = (r.shared_scopes as string[]) ?? [];
          return {
            id: r.id, kind: r.kind, message: r.message, status: r.status, createdAt: new Date(r.created_at as string).toISOString(), updatedAt: new Date(r.updated_at as string).toISOString(),
            assignedTo: r.assigned_to, response: r.response, createdVia: r.created_via,
            name: s.includes("contatti") ? `${r.first_name} ${r.last_name}` : "Persona iscritta",
            // L'appuntamento è visibile solo se condiviso oppure allegato dalla persona alla richiesta stessa.
            appointment: r.appt_at ? { label: whenLong(r.appt_at as string), site: r.appt_site } : null,
          };
        }),
        events: events.map((e) => ({
          id: e.id, title: e.title, kind: e.kind, status: e.status, participation: e.participation, place: e.place_name, capacity: e.capacity, registered: e.registered,
          startsAt: new Date(e.starts_at).toISOString(), label: whenLong(e.starts_at),
          // Numero completo solo a chi ha dato il consenso proprio per essere ricontattato; per i membri resta come nella vista persone.
          contacts: (e.contacts ?? []).map((c) => ({ name: c.name, phone: c.phone ? (c.consented ? c.phone : maskPhone(c.phone)) : null })),
        })),
        tasks,
        privacyNote: "Vedi solo le persone che hanno collegato Rete Salute Demo e solo gli ambiti che hanno scelto di condividere; degli iscritti agli eventi vedi il numero e, solo se l'hanno scelto, nome e telefono. Nessun accesso allo spazio sanitario.",
      };
    });
  }
  return withUser(u(user), async (q) => {
    const associations = await q.all<Record<string, unknown>>(
      `select a.id, a.name, a.description, a.referent_name, a.phone, a.email, a.hours,
              (select count(*)::int from association_memberships m join citizens c on c.id = m.citizen_id where m.association_id = a.id and m.status = 'active' and c.organization_id = $1) as linked
       from associations a order by a.name`,
      [user.organizationId],
    );
    const requests = await q.all<Record<string, unknown>>(
      `select r.id, r.kind, r.status, r.created_at, r.created_via, c.first_name, c.last_name, a.name as association, ap.starts_at
       from support_requests r join citizens c on c.id = r.citizen_id join associations a on a.id = r.association_id left join appointments ap on ap.id = r.appointment_id
       order by r.created_at desc limit 30`,
    );
    return {
      mode: "institution" as const,
      associations,
      requests: requests.map((r) => ({ id: r.id, kind: r.kind, status: r.status, createdAt: new Date(r.created_at as string).toISOString(), createdVia: r.created_via, name: `${r.first_name} ${(r.last_name as string).charAt(0)}.`, association: r.association, appointment: r.starts_at ? whenLong(r.starts_at as string) : null })),
      privacyNote: "L'ente vede le richieste di supporto legate ai propri cittadini per coordinare l'accompagnamento.",
    };
  });
}

export async function agentsOverview(user: SessionUser) {
  return withUser(u(user), async (q) => {
    const rows = await q.all<Record<string, unknown>>("select key, name, description, status, functions, consumes, produces, ops_count, error_count, last_activity_at, last_activity from agents");
    const tasks = await q.all<Record<string, unknown>>("select id, agent_key, kind, status, error, requires_human, started_at, finished_at, input from agent_tasks order by started_at desc limit 200");
    const evs = await q.all<Record<string, unknown>>("select id, type, summary, agents, origin, created_at from system_events order by id desc limit 120");
    const interventions = await q.all<Record<string, unknown>>("select created_by, count(*)::int n from human_interventions where status <> 'done' group by created_by");
    return AGENTS.map((def) => {
      const r = rows.find((x) => x.key === def.key) ?? {};
      const t = tasks.filter((x) => x.agent_key === def.key);
      return {
        ...def,
        status: r.status ?? "idle",
        opsCount: r.ops_count ?? 0,
        errorCount: r.error_count ?? 0,
        lastActivityAt: r.last_activity_at ? new Date(r.last_activity_at as string).toISOString() : null,
        lastActivity: r.last_activity ?? null,
        recentTasks: t.slice(0, 8).map((x) => ({ id: x.id, kind: x.kind, status: x.status, error: x.error, startedAt: new Date(x.started_at as string).toISOString() })),
        errors: t.filter((x) => x.status === "failed").slice(0, 5).map((x) => ({ kind: x.kind, error: x.error, at: new Date(x.started_at as string).toISOString() })),
        blocked: t.filter((x) => x.status === "blocked").length,
        humanRequests: Number(interventions.find((i) => i.created_by === def.key)?.n ?? 0),
        events: evs.filter((e) => ((e.agents as string[]) ?? []).includes(def.key)).slice(0, 8).map((e) => ({ id: e.id, type: e.type, summary: e.summary, origin: e.origin, createdAt: new Date(e.created_at as string).toISOString() })),
      };
    });
  });
}

export async function listEvents(user: SessionUser, f: { afterId?: number; limit?: number; type?: string | null; correlation?: string | null }) {
  return withUser(u(user), (q) =>
    q.all<Record<string, unknown>>(
      `select e.id, e.type, e.summary, e.agents, e.origin, e.actor_kind, e.citizen_id, e.correlation_id, e.payload, e.created_at, c.first_name, c.last_name
       from system_events e left join citizens c on c.id = e.citizen_id
       where e.id > $1 and ($3::text is null or e.type like $3 || '%') and ($4::uuid is null or e.correlation_id = $4) order by e.id desc limit $2`,
      [f.afterId ?? 0, Math.min(300, f.limit ?? 80), f.type ?? null, f.correlation ?? null],
    ),
  ).then((rows) => rows.map((e) => ({ ...e, id: Number(e.id), citizenName: e.first_name ? `${e.first_name} ${e.last_name}` : null, createdAt: new Date(e.created_at as string).toISOString() })));
}

export async function resolveIntervention(user: SessionUser, id: string, resolution: string) {
  const h = await withUser(u(user), (q) => q.one<{ id: string; citizen_id: string | null }>("select id, citizen_id from human_interventions where id = $1", [id]));
  if (!h) throw notFound("Intervento");
  return withAgent("orchestrator", async (q) => {
    await q.all("update human_interventions set status = 'done', resolved_at = now(), resolution = $2, assigned_to = $3 where id = $1", [id, resolution, user.displayName]);
    await emit(q, { type: "intervention.resolved", summary: `Intervento umano completato da ${user.displayName}`, agents: ["orchestrator"], actorKind: "operator", actorId: user.id, citizenId: h.citizen_id, organizationId: user.organizationId });
    return { id, status: "done" };
  });
}

export async function createCampaign(user: SessionUser, c: { name: string; program: string; district?: string | null; description?: string; startsOn: string; endsOn: string }) {
  if (!user.organizationId) throw forbidden();
  return withAgent("orchestrator", async (q) => {
    const row = await q.one<{ id: string }>("insert into prevention_campaigns (organization_id, name, program, district, description, starts_on, ends_on, status, created_by) values ($1,$2,$3,$4,$5,$6,$7,'draft',$8) returning id", [user.organizationId, c.name, c.program, c.district ?? null, c.description ?? null, c.startsOn, c.endsOn, user.id]);
    await audit(q, { entity: "campaign", entityId: row!.id, action: "crea", after: c, actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    await emit(q, { type: "campaign.created", summary: `Nuova campagna in bozza: ${c.name}`, agents: ["orchestrator"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    return { id: row!.id };
  });
}

export async function setCampaignStatus(user: SessionUser, id: string, status: "draft" | "active" | "closed") {
  const c = await withUser(u(user), (q) => q.one<{ id: string; name: string; status: string }>("select id, name, status from prevention_campaigns where id = $1", [id]));
  if (!c) throw notFound("Campagna");
  return withAgent("orchestrator", async (q) => {
    await q.all("update prevention_campaigns set status = $2 where id = $1", [id, status]);
    await audit(q, { entity: "campaign", entityId: id, action: "stato", before: c.status, after: status, actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    await emit(q, { type: "campaign.status", summary: `Campagna «${c.name}»: ${status === "active" ? "attivata" : status === "closed" ? "chiusa" : "riportata in bozza"}`, agents: ["orchestrator"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    return { id, status };
  });
}

/** Import CSV (nome;cognome;anno_nascita;distretto;cellulare;fisso;lingua): crea persone e inviti, errori riga per riga. */
export async function importCsv(user: SessionUser, campaignId: string, csv: string) {
  const camp = await withUser(u(user), (q) => q.one<{ id: string; program: string; organization_id: string }>("select id, program, organization_id from prevention_campaigns where id = $1", [campaignId]));
  if (!camp) throw notFound("Campagna");
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = lines[0]?.toLowerCase().includes("nome") ? lines.shift() : null;
  void header;
  const errors: { row: number; error: string }[] = [];
  let created = 0;
  await withAgent("orchestrator", async (q) => {
    for (const [i, line] of lines.entries()) {
      const [first, last, year, district, mobile, landline, lang] = line.split(/[;,]/).map((s) => s?.trim());
      if (!first || !last) { errors.push({ row: i + 2, error: "Nome e cognome obbligatori" }); continue; }
      if (!/^\d{4}$/.test(year ?? "")) { errors.push({ row: i + 2, error: "Anno di nascita non valido" }); continue; }
      if (!["Centro", "Periferia Est", "Colline", "Litorale"].includes(district ?? "")) { errors.push({ row: i + 2, error: `Distretto sconosciuto: ${district}` }); continue; }
      if (!mobile && !landline) { errors.push({ row: i + 2, error: "Serve almeno un numero di telefono" }); continue; }
      const c = await q.one<{ id: string }>("insert into citizens (organization_id, first_name, last_name, sex, birth_year, district, mobile, landline, language) values ($1,$2,$3,'F',$4,$5,$6,$7,$8) returning id", [camp.organization_id, first, last, Number(year), district, mobile || null, landline || null, lang || "it"]);
      await q.all("insert into contact_profiles (citizen_id, updated_source) values ($1,'import')", [c!.id]);
      await q.all("insert into invitations (campaign_id, citizen_id, link_code, link_expires_at) values ($1,$2,$3, now() + interval '60 days')", [campaignId, c!.id, linkCode()]);
      created++;
    }
    await emit(q, { type: "campaign.import", summary: `Import CSV: ${created} persone e inviti creati, ${errors.length} righe con errori`, agents: ["orchestrator", "guardian"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
  });
  return { created, errors };
}

void ((q: Q) => q);
