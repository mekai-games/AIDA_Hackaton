import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { claimsFor, type SessionUser } from "../auth";
import { type Q, withAgent, withSystem, withUser } from "../db";
import { env } from "../env";
import { conflict, forbidden, notFound } from "../errors";
import { audit, emit, openIntervention, track } from "../events";

/**
 * Casi: ciò che Aida non risolve da sola e passa a una persona.
 * - da affidare: cascata esaurita, nessuna risposta → Aida propone il volontario più adatto, l'operatore conferma;
 * - da rivedere: richieste di un operatore, fatti delicati da confermare, segnalazioni del Guardian;
 * - particolari: recapiti mancanti o errati, lettere tornate indietro;
 * - affidati: in mano ai volontari, finché non tornano con un esito.
 * Il resto (chiamate, SMS, promemoria) lo fa Aida al lavoro, senza operatore.
 */

// ───────────── Schema e volontari dimostrativi (applicati a caldo anche su un server già acceso) ─────────────
const g = globalThis as unknown as { __aidaCasiPronti?: Promise<void> };

export function assicuraCasi(): Promise<void> {
  g.__aidaCasiPronti ??= (async () => {
    await withSystem(async (q) => {
      const c = await q.one<{ t: string | null }>("select to_regclass('public.volunteers')::text as t");
      if (!c?.t) {
        const f = "0005_volontari.sql";
        await q.exec(readFileSync(path.join(env().migrationsDir, f), "utf8"));
        await q.all("insert into aida.schema_migrations(name) values ($1) on conflict do nothing", [f]);
      }
      const n = await q.one<{ n: number }>("select count(*)::int as n from volunteers");
      if ((n?.n ?? 0) > 0) return;
      const a = await q.one<{ id: string }>("select id from associations order by created_at limit 1");
      if (!a) return;
      for (const v of VOLONTARI) {
        await q.all(
          "insert into volunteers (association_id, name, districts, languages, skills, days, bands, capacity) values ($1,$2,$3,$4,$5,$6,$7,$8)",
          [a.id, v.name, v.districts, v.languages, v.skills, v.days, v.bands, v.capacity],
        );
      }
    });
  })().catch((e) => {
    g.__aidaCasiPronti = undefined;
    throw e;
  });
  return g.__aidaCasiPronti;
}

/** Volontari inventati della rete dimostrativa (nessuna persona reale). */
const VOLONTARI = [
  { name: "Giovanna Ruggeri", districts: ["Colline"], languages: ["it"], skills: ["visita", "telefono"], days: ["lun", "mer", "ven"], bands: ["mattina"], capacity: 4 },
  { name: "Paolo Marchetti", districts: ["Colline", "Centro"], languages: ["it"], skills: ["accompagnamento", "auto"], days: ["mar", "gio", "sab"], bands: ["mattina", "pomeriggio"], capacity: 3 },
  { name: "Ana Moldovan", districts: ["Periferia Est"], languages: ["it", "ro"], skills: ["telefono", "visita"], days: ["lun", "mar", "gio"], bands: ["pomeriggio", "sera"], capacity: 4 },
  { name: "Youssef Haddad", districts: ["Periferia Est", "Centro"], languages: ["it", "ar", "fr"], skills: ["telefono", "accompagnamento"], days: ["mer", "ven", "sab"], bands: ["sera"], capacity: 3 },
  { name: "Iryna Shevchenko", districts: ["Litorale"], languages: ["it", "uk"], skills: ["telefono", "visita"], days: ["lun", "gio"], bands: ["pomeriggio"], capacity: 3 },
  { name: "Carla Bertolini", districts: ["Litorale"], languages: ["it", "en"], skills: ["accompagnamento", "auto", "visita"], days: ["mar", "mer", "sab"], bands: ["mattina"], capacity: 4 },
  { name: "Marco Sala", districts: ["Centro"], languages: ["it", "es"], skills: ["telefono"], days: ["lun", "mar", "mer", "gio", "ven"], bands: ["sera"], capacity: 5 },
  { name: "Lin Wei", districts: ["Centro", "Periferia Est"], languages: ["it", "zh", "en"], skills: ["telefono", "visita"], days: ["sab"], bands: ["mattina", "pomeriggio"], capacity: 2 },
];

const LINGUA: Record<string, string> = { it: "italiano", ro: "rumeno", ar: "arabo", fr: "francese", es: "spagnolo", zh: "cinese", uk: "ucraino", en: "inglese" };
const FASCIA: Record<string, string> = { mattina: "di mattina", pomeriggio: "di pomeriggio", sera: "di sera", dopo_18: "di sera" };

// ───────────── Il volontario migliore per una persona ─────────────
export interface Candidato { id: string; name: string; score: number; reasons: string[]; load: number; capacity: number }
export interface Proposta { scelto: Candidato | null; alternative: Candidato[]; bisogni: string[]; calcolataIl: string }

/** Regole spiegabili, nessun dato clinico: quartiere, lingua, bisogni organizzativi, fascia oraria, carico. */
export async function propostaVolontario(q: Q, citizenId: string): Promise<Proposta> {
  return track(q, "community", "trova_volontario", { citizenId }, async () => {
    const c = await q.one<{ district: string; language: string; birth_year: number; mobile: string | null; landline: string | null; band: string | null; needs: string[] | null; letter: string | null; barrier: string | null }>(
      `select c.district, c.language, c.birth_year, c.mobile, c.landline, p.preferred_time_band as band, p.communication_needs as needs,
              (select i.letter_status from invitations i where i.citizen_id = c.id order by i.invited_at desc limit 1) as letter,
              (select b.category_key from barriers b where b.citizen_id = c.id order by b.created_at desc limit 1) as barrier
       from citizens c left join contact_profiles p on p.citizen_id = c.id where c.id = $1`,
      [citizenId],
    );
    if (!c) throw notFound("Persona");
    const age = new Date().getFullYear() - c.birth_year;
    const serve: string[] = [];
    if (!c.mobile && !c.landline) serve.push("visita");
    else if (!c.mobile && age >= 70) serve.push("visita");
    if (c.letter === "restituita") serve.push("visita");
    if (age >= 75 || c.barrier === "trasporto") serve.push("accompagnamento");
    const bisogni = [
      ...(c.language !== "it" ? [`parla ${LINGUA[c.language] ?? c.language}`] : []),
      ...(serve.includes("visita") ? ["serve passare a casa"] : []),
      ...(serve.includes("accompagnamento") ? ["potrebbe servire un passaggio"] : []),
    ];
    const vols = await q.all<{ id: string; name: string; districts: string[]; languages: string[]; skills: string[]; days: string[]; bands: string[]; capacity: number; load: number }>(
      `select v.id, v.name, v.districts, v.languages, v.skills, v.days, v.bands, v.capacity,
              (select count(*)::int from human_interventions h where h.volunteer_id = v.id and h.status <> 'done') as load
       from volunteers v where v.active order by v.name`,
    );
    const banda = c.band === "dopo_18" ? "sera" : c.band;
    const cand: Candidato[] = vols
      .filter((v) => v.load < v.capacity)
      .map((v) => {
        let score = 0;
        const reasons: string[] = [];
        if (v.districts.includes(c.district)) {
          score += 3;
          reasons.push(`Copre il suo quartiere (${c.district})`);
        }
        if (c.language !== "it") {
          if (v.languages.includes(c.language)) {
            score += 3;
            reasons.push(`Parla ${LINGUA[c.language] ?? c.language}, come lei`);
          } else score -= 2;
        }
        for (const s of [...new Set(serve)]) {
          const ok = v.skills.includes(s) || (s === "accompagnamento" && v.skills.includes("auto"));
          if (ok) {
            score += 2;
            reasons.push(s === "visita" ? "Fa visite a domicilio" : "Può accompagnarla, anche in auto");
          }
        }
        if (banda && v.bands.includes(banda)) {
          score += 1;
          reasons.push(`Libero ${FASCIA[banda] ?? banda}, quando lei risponde di più`);
        }
        const ratio = v.load / v.capacity;
        score -= ratio * 1.5;
        reasons.push(v.load === 0 ? "Nessun caso aperto" : `${v.load} ${v.load === 1 ? "caso aperto" : "casi aperti"} su ${v.capacity}`);
        return { id: v.id, name: v.name, score: Number(score.toFixed(2)), reasons, load: v.load, capacity: v.capacity };
      })
      .sort((a, b) => b.score - a.score || a.load - b.load);
    return { scelto: cand[0] ?? null, alternative: cand.slice(1, 4), bisogni, calcolataIl: new Date().toISOString() };
  }, { from: "orchestrator" });
}

// ───────────── Elenco dei casi ─────────────
const nome = (a: string | null, b: string | null) => (a ? `${a} ${b ?? ""}`.trim() : null);
const KIND_FRASE: Record<string, string> = {
  richiamata: "vuole parlare con una persona",
  clinica: "ha segnalato qualcosa che richiede un professionista",
  verifica_fatto: "un dato da verificare",
  guardian: "il Guardian ha fermato un'operazione",
  supporto: "chiede aiuto",
  accompagnamento: "chiede un accompagnamento",
  irraggiungibile: "nessuna risposta dopo tutti i tentativi",
};

export async function listaCasi(user: SessionUser) {
  await assicuraCasi();
  if (user.role === "association_operator") return casiAssociazione(user);
  const claims = claimsFor(user);
  const base = await withUser(claims, async (q) => {
    const interventi = await q.all<{ id: string; kind: string; priority: "normale" | "alta"; reason: string; status: string; created_at: string; created_by: string; citizen_id: string | null; invitation_id: string | null; first_name: string | null; last_name: string | null; district: string | null; birth_year: number | null; volunteer_id: string | null; volunteer_name: string | null; match: Proposta | null; assigned_to: string | null }>(
      `select h.id, h.kind, h.priority, h.reason, h.status, h.created_at, h.created_by, h.citizen_id, h.invitation_id, c.first_name, c.last_name, c.district, c.birth_year,
              h.volunteer_id, v.name as volunteer_name, h.match, h.assigned_to
       from human_interventions h left join citizens c on c.id = h.citizen_id left join volunteers v on v.id = h.volunteer_id
       where h.status <> 'done' order by (h.priority = 'alta') desc, h.created_at desc limit 60`,
    );
    const fatti = await q.all<{ id: string; field: string; value: string; source_quote: string; created_at: string; citizen_id: string; first_name: string; last_name: string; confidence: number }>(
      `select f.id, f.field, f.value, f.source_quote, f.created_at, f.citizen_id, c.first_name, c.last_name, f.confidence
       from extracted_facts f join citizens c on c.id = f.citizen_id where f.status = 'pending' order by f.created_at desc limit 20`,
    );
    const particolari = await q.all<{ citizen_id: string; first_name: string; last_name: string; district: string; motivo: string }>(
      `select distinct on (c.id) c.id as citizen_id, c.first_name, c.last_name, c.district,
              case when c.mobile is null and c.landline is null then 'recapiti'
                   when exists (select 1 from contact_events e where e.citizen_id = c.id and e.outcome = 'numero_errato') then 'numero'
                   else 'lettera' end as motivo
       from citizens c join invitations i on i.citizen_id = c.id join prevention_campaigns pc on pc.id = i.campaign_id
       where pc.status = 'active' and i.status in ('inviato', 'irraggiungibile')
         and not exists (select 1 from human_interventions h where h.citizen_id = c.id and h.status <> 'done')
         and ((c.mobile is null and c.landline is null)
              or exists (select 1 from contact_events e where e.citizen_id = c.id and e.outcome = 'numero_errato')
              or (i.letter_status = 'restituita' and c.mobile is null))
       order by c.id limit 8`,
    );
    const segue = await q.one<{ persone: number; oggi: number; confermate_oggi: number }>(
      `select (select count(*)::int from invitations i join prevention_campaigns pc on pc.id = i.campaign_id where pc.status = 'active' and i.status in ('inviato','raggiunta','irraggiungibile')) as persone,
              (select count(*)::int from contact_events e where e.direction = 'out' and e.created_by in ('autopilota','outreach') and e.occurred_at >= date_trunc('day', now())) as oggi,
              (select count(*)::int from appointments a where a.confirmed_at >= date_trunc('day', now()) and a.confirmed_via in ('sms','link','voce')) as confermate_oggi`,
    );
    return { interventi, fatti, particolari, segue };
  });

  // Proposte mancanti: Aida le calcola ora e le ricorda nel caso.
  const daAffidare = base.interventi.filter((h) => h.kind === "irraggiungibile" && !h.volunteer_id && h.citizen_id);
  for (const h of daAffidare.filter((x) => !x.match)) {
    h.match = await withAgent("community", async (q) => {
      const p = await propostaVolontario(q, h.citizen_id!);
      await q.all("update human_interventions set match = $2 where id = $1", [h.id, JSON.stringify(p)]);
      return p;
    });
  }
  const anni = (y: number | null) => (y ? new Date().getFullYear() - y : null);
  const persona = (h: { citizen_id: string | null; first_name: string | null; last_name: string | null; district: string | null; birth_year: number | null }) =>
    h.citizen_id ? { id: h.citizen_id, name: nome(h.first_name, h.last_name)!, sub: [anni(h.birth_year) && `${anni(h.birth_year)} anni`, h.district].filter(Boolean).join(" · ") } : null;
  return {
    ruolo: "ente" as const,
    segue: base.segue,
    daAffidare: daAffidare.map((h) => ({ id: h.id, persona: persona(h), motivo: h.reason, dal: new Date(h.created_at).toISOString(), proposta: h.match })),
    daRivedere: [
      ...base.interventi
        .filter((h) => h.kind !== "irraggiungibile" && h.status === "open" && !h.volunteer_id)
        .map((h) => ({ tipo: "intervento" as const, id: h.id, kind: h.kind, alta: h.priority === "alta", persona: persona(h), titolo: KIND_FRASE[h.kind] ?? h.kind, dettaglio: h.reason, dal: new Date(h.created_at).toISOString() })),
      ...base.fatti.map((f) => ({ tipo: "fatto" as const, id: f.id, kind: f.field, alta: false, persona: { id: f.citizen_id, name: `${f.first_name} ${f.last_name}`, sub: "" }, titolo: `confermi «${f.value}» come ${f.field.replace(/_/g, " ")}?`, dettaglio: f.source_quote, dal: new Date(f.created_at).toISOString() })),
    ],
    particolari: base.particolari.map((p) => ({ id: p.citizen_id, persona: { id: p.citizen_id, name: `${p.first_name} ${p.last_name}`, sub: p.district }, motivo: p.motivo === "recapiti" ? "Nessun numero di telefono: serve aggiornare i recapiti." : p.motivo === "numero" ? "Il numero risulta errato: serve un recapito nuovo." : "La lettera è tornata indietro e c'è solo il fisso." })),
    affidati: base.interventi
      .filter((h) => h.volunteer_id)
      .map((h) => ({ id: h.id, persona: persona(h), volontario: h.volunteer_name ?? h.assigned_to ?? "Volontario", motivo: h.reason, dal: new Date(h.created_at).toISOString(), stato: h.status })),
  };
}

/** Vista dell'associazione: le persone affidate ai suoi volontari e le richieste di aiuto arrivate dall'app. */
async function casiAssociazione(user: SessionUser) {
  return withUser(claimsFor(user), async (q) => {
    const affidati = await q.all<{ id: string; reason: string; status: string; created_at: string; citizen_id: string | null; first_name: string | null; last_name: string | null; district: string | null; volunteer_name: string | null; match: Proposta | null }>(
      `select h.id, h.reason, h.status, h.created_at, h.citizen_id, c.first_name, c.last_name, c.district, v.name as volunteer_name, h.match
       from human_interventions h left join citizens c on c.id = h.citizen_id left join volunteers v on v.id = h.volunteer_id
       where h.association_id = $1 and h.status <> 'done' order by h.created_at desc`,
      [user.associationId],
    );
    const richieste = await q.all<{ id: string; kind: string; message: string; status: string; created_at: string; first_name: string | null; last_name: string | null; assigned_to: string | null }>(
      `select r.id, r.kind, r.message, r.status, r.created_at, c.first_name, c.last_name, r.assigned_to
       from support_requests r left join citizens c on c.id = r.citizen_id
       where r.association_id = $1 and r.status in ('nuova', 'presa_in_carico') order by r.created_at desc limit 30`,
      [user.associationId],
    );
    const volontari = await q.all<{ id: string; name: string; districts: string[]; load: number; capacity: number }>(
      `select v.id, v.name, v.districts, v.capacity, (select count(*)::int from human_interventions h where h.volunteer_id = v.id and h.status <> 'done') as load
       from volunteers v where v.association_id = $1 and v.active order by v.name`,
      [user.associationId],
    );
    return {
      ruolo: "associazione" as const,
      affidati: affidati.map((h) => ({ id: h.id, persona: h.first_name ? { id: h.citizen_id!, name: `${h.first_name} ${h.last_name}`, sub: h.district ?? "" } : null, volontario: h.volunteer_name ?? "Da assegnare", motivo: h.reason, dal: new Date(h.created_at).toISOString(), perche: h.match?.scelto?.reasons ?? [] })),
      richieste: richieste.map((r) => ({ id: r.id, kind: r.kind, messaggio: r.message, stato: r.status, chi: nome(r.first_name, r.last_name), dal: new Date(r.created_at).toISOString(), assegnata: r.assigned_to })),
      volontari,
    };
  });
}

// ───────────── Azioni ─────────────
/** L'operatore conferma (o cambia) il volontario: il caso passa all'associazione, che riceve solo nome, quartiere e motivo. */
export async function affidaCaso(user: SessionUser, id: string, volunteerId?: string | null) {
  await assicuraCasi();
  const h = await withUser(claimsFor(user), (q) => q.one<{ id: string; citizen_id: string | null; status: string; volunteer_id: string | null; match: Proposta | null; organization_id: string | null }>("select id, citizen_id, status, volunteer_id, match, organization_id from human_interventions where id = $1", [id]));
  if (!h) throw notFound("Caso");
  if (h.status === "done") throw conflict("Il caso è già chiuso.");
  const scelto = volunteerId ?? h.match?.scelto?.id;
  if (!scelto) throw conflict("Nessun volontario disponibile per questo caso.");
  return withAgent("community", async (q) => {
    const v = await q.one<{ id: string; name: string; association_id: string; load: number; capacity: number }>(
      "select v.id, v.name, v.association_id, v.capacity, (select count(*)::int from human_interventions x where x.volunteer_id = v.id and x.status <> 'done') as load from volunteers v where v.id = $1 and v.active",
      [scelto],
    );
    if (!v) throw notFound("Volontario");
    if (v.load >= v.capacity) throw conflict(`${v.name} è al completo: scegli un altro volontario.`);
    const c = h.citizen_id ? await q.one<{ first_name: string; last_name: string }>("select first_name, last_name from citizens where id = $1", [h.citizen_id]) : null;
    await q.all("update human_interventions set status = 'in_progress', volunteer_id = $2, association_id = $3, assigned_to = $4 where id = $1", [id, v.id, v.association_id, v.name]);
    await audit(q, { entity: "intervention", entityId: id, action: "affidamento", after: { volunteer: v.name }, actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    await emit(q, {
      type: "intervention.assigned",
      summary: `${c ? `${c.first_name} ${c.last_name.charAt(0)}.` : "Un caso"} affidata a ${v.name}${volunteerId && volunteerId !== h.match?.scelto?.id ? " (scelta dell'operatore)" : " (proposta di Aida)"}`,
      agents: ["orchestrator", "community"],
      actorKind: "operator",
      actorId: user.id,
      citizenId: h.citizen_id,
      organizationId: h.organization_id,
      associationId: v.association_id,
      payload: { interventionId: id, volunteer: v.name },
    });
    return { ok: true, volontario: v.name };
  }, claimsFor(user));
}

/** Chiude un caso con un esito, dall'ente o dall'associazione che lo segue. */
export async function chiudiCaso(user: SessionUser, id: string, esito: string) {
  const h = await withUser(claimsFor(user), (q) => q.one<{ id: string; citizen_id: string | null; association_id: string | null; organization_id: string | null; invitation_id: string | null }>("select id, citizen_id, association_id, organization_id, invitation_id from human_interventions where id = $1 and status <> 'done'", [id]));
  if (!h) throw notFound("Caso");
  if (user.role === "association_operator" && h.association_id !== user.associationId) throw forbidden();
  return withAgent("orchestrator", async (q) => {
    await q.all("update human_interventions set status = 'done', resolved_at = now(), resolution = $2 where id = $1", [id, esito]);
    // Raggiunta di persona: l'invito esce da "irraggiungibile" e Aida riprende da lì.
    if (h.invitation_id) await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'irraggiungibile'", [h.invitation_id]);
    await audit(q, { entity: "intervention", entityId: id, action: "chiusura", after: { esito }, actorKind: user.role === "association_operator" ? "association" : "operator", actorId: user.id, organizationId: h.organization_id });
    await emit(q, {
      type: "intervention.resolved",
      summary: `Caso chiuso: ${esito}`,
      agents: user.role === "association_operator" ? ["community", "orchestrator"] : ["orchestrator"],
      actorKind: user.role === "association_operator" ? "association" : "operator",
      actorId: user.id,
      citizenId: h.citizen_id,
      organizationId: h.organization_id,
      associationId: h.association_id,
      payload: { interventionId: id },
    });
    return { ok: true };
  }, claimsFor(user));
}


/** Un caso particolare (recapiti mancanti, lettera tornata) passa ai volontari: Aida apre il caso e propone chi mandare. */
export async function apriCasoVolontario(user: SessionUser, citizenId: string) {
  await assicuraCasi();
  const c = await withUser(claimsFor(user), (q) =>
    q.one<{ id: string; organization_id: string; first_name: string; last_name: string; invitation_id: string | null }>(
      "select c.id, c.organization_id, c.first_name, c.last_name, (select i.id from invitations i where i.citizen_id = c.id order by i.invited_at desc limit 1) as invitation_id from citizens c where c.id = $1",
      [citizenId],
    ),
  );
  if (!c) throw notFound("Persona");
  return withAgent("orchestrator", async (q) => {
    const aperto = await q.one<{ id: string }>("select id from human_interventions where citizen_id = $1 and status <> 'done' limit 1", [citizenId]);
    if (aperto) throw conflict("C'è già un caso aperto per questa persona.");
    const id = await openIntervention(q, { kind: "irraggiungibile", reason: "Recapiti mancanti o non validi: serve qualcuno che passi di persona.", citizenId, invitationId: c.invitation_id, organizationId: c.organization_id, createdBy: "operatore" });
    const p = await propostaVolontario(q, citizenId);
    await q.all("update human_interventions set match = $2 where id = $1", [id, JSON.stringify(p)]);
    return { id, proposta: p };
  }, claimsFor(user));
}
