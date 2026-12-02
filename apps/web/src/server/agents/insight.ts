import "server-only";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { claimsFor, type SessionUser } from "../auth";
import { claude, claudeAvailable, describeClaudeError, FALLBACK_BETA, MODEL } from "../claude";
import { withAgent, withSystem, withUser } from "../db";
import { conflict, notFound } from "../errors";
import { audit, emit, track } from "../events";
import { addDays, prng } from "../util";
import { CHANNEL_LABEL } from "../services/outreach";

/**
 * Insight Agent: solo statistiche AGGREGATE (mai punteggi di rischio individuale).
 * Le nuove categorie sono proposte dal modello e applicate solo dopo approvazione di un operatore.
 */

export async function intelligence(user: SessionUser) {
  return withUser(claimsFor(user), async (q) => {
    const channels = await q.all<{ channel: string; attempts: number; answered: number }>(
      "select channel, count(*)::int attempts, count(*) filter (where outcome = 'risposto')::int answered from contact_events where direction = 'out' and channel in ('sms','voce','farmacia','medico','volontario') and outcome not in ('in_corso','bloccato') group by channel",
    );
    const adhesion = await q.all<{ program: string; total: number; confirmed: number; presented: number }>(
      `select pc.program, count(*)::int total, count(*) filter (where i.status in ('confermato','spostato','presentata'))::int confirmed, count(*) filter (where i.status = 'presentata')::int presented
       from invitations i join prevention_campaigns pc on pc.id = i.campaign_id where pc.status = 'active' group by pc.program`,
    );
    const districts = await q.all<{ district: string; total: number; reached: number; confirmed: number; unreachable: number; returned: number }>(
      `select c.district, count(*)::int total, count(*) filter (where i.status not in ('inviato','irraggiungibile'))::int reached,
              count(*) filter (where i.status in ('confermato','spostato','presentata'))::int confirmed, count(*) filter (where i.status = 'irraggiungibile')::int unreachable,
              count(*) filter (where i.letter_status = 'restituita')::int returned
       from invitations i join citizens c on c.id = i.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id where pc.status = 'active' group by c.district order by c.district`,
    );
    const hours = await q.all<{ band: string; channel: string; attempts: number; answered: number }>(
      `select case when (meta->>'hour')::int < 13 then 'Mattina (8–13)' when (meta->>'hour')::int < 18 then 'Pomeriggio (13–18)' else 'Sera (dopo le 18)' end as band, channel,
              count(*)::int attempts, count(*) filter (where outcome = 'risposto')::int answered
       from contact_events where meta ? 'hour' and channel in ('sms','voce') group by 1, 2 order by 1`,
    );
    const barriers = await q.all<{ district: string; key: string; name: string; n: number }>(
      "select b.district, b.category_key as key, bc.name, count(*)::int n from barriers b join barrier_categories bc on bc.key = b.category_key group by 1, 2, 3",
    );
    const categories = await q.all<{ key: string; name: string; created_by: string }>("select key, name, created_by from barrier_categories order by created_at");
    const accompaniment = await q.one<{ requests: number; open: number }>("select count(*)::int requests, count(*) filter (where status in ('nuova','presa_in_carico'))::int open from support_requests where kind = 'accompagnamento'");
    const appts = await q.one<{ confirmed: number; completed: number; pending: number }>(
      "select count(*) filter (where status in ('confirmed','rescheduled'))::int confirmed, count(*) filter (where status = 'completed')::int completed, count(*) filter (where status = 'pending')::int pending from appointments",
    );
    const proposals = await q.all<Record<string, unknown>>("select id, key, name, description, examples, people_count, status, generated_by, created_at, decided_at from category_proposals order by created_at desc");
    const other = await q.one<{ n: number }>("select count(*)::int n from barriers where category_key = 'altro'");
    return {
      channels: channels.map((c) => ({ ...c, label: CHANNEL_LABEL[c.channel] ?? c.channel, rate: c.attempts ? c.answered / c.attempts : 0 })),
      adhesion,
      districts,
      hours,
      barriers,
      categories,
      accompaniment,
      appointments: appts,
      proposals: proposals.map((p) => ({ ...p, createdAt: new Date(p.created_at as string).toISOString() })),
      otherCount: other?.n ?? 0,
      notice: "Statistiche aggregate su dati sintetici. Nessun punteggio di rischio sanitario individuale.",
    };
  });
}

const ProposalSchema = z.object({
  groups: z.array(
    z.object({
      key: z.string().describe("chiave breve in snake_case, es. accompagnamento"),
      name: z.string(),
      description: z.string(),
      examples: z.array(z.string()).describe("3 frasi di esempio copiate dall'elenco"),
      indices: z.array(z.number().int()).describe("indici delle frasi del gruppo"),
    }),
  ),
});

export async function analyzeBarriers(user: SessionUser) {
  const rows = await withUser(claimsFor(user), (q) =>
    q.all<{ id: string; free_text: string | null; citizen_id: string }>("select id, free_text, citizen_id from barriers where category_key = 'altro' and free_text is not null order by created_at"),
  );
  const existing = await withUser(claimsFor(user), (q) => q.all<{ key: string; name: string }>("select key, name from barrier_categories"));
  if (rows.length < 5) throw conflict("Servono almeno 5 risposte libere per proporre una categoria.");
  let groups: z.infer<typeof ProposalSchema>["groups"] = [];
  let engine = "claude";
  if (claudeAvailable()) {
    try {
      const resp = await claude().beta.messages.parse({
        model: MODEL(),
        max_tokens: 8000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(ProposalSchema) },
        system: `Raggruppa risposte libere sui motivi organizzativi per cui le persone non vanno agli appuntamenti di prevenzione.
Restituisci solo gruppi di almeno 5 frasi simili, ciascuno con chiave, nome breve, descrizione di una riga, 3 esempi copiati letteralmente e gli indici delle frasi.
Non creare categorie cliniche (malattie, sintomi, farmaci) né categorie già esistenti: ${existing.map((e) => e.name).join(", ")}.`,
        messages: [{ role: "user", content: rows.map((r, i) => `${i}. ${r.free_text}`).join("\n") }],
      });
      groups = resp.parsed_output?.groups ?? [];
    } catch (e) {
      engine = "regole";
      console.warn("[aida] insight fallback:", describeClaudeError(e));
    }
  } else engine = "regole";
  if (engine === "regole") {
    const idx = rows.map((r, i) => (/(accompagn|nessuno che mi porti|non guida|da sola|passaggio|portava|autobus|macchina|venga con me)/i.test(r.free_text ?? "") ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 5) groups = [{ key: "accompagnamento", name: "Accompagnamento", description: "Non ha nessuno che la accompagni o la porti all'appuntamento", examples: idx.slice(0, 3).map((i) => rows[i].free_text!), indices: idx }];
  }
  const existingKeys = new Set(existing.map((e) => e.key));
  return withAgent("insight", (q) =>
    track(q, "insight", "proponi_categoria", { n: rows.length, engine }, async () => {
      const out = [];
      for (const g of groups) {
        const ids = [...new Set(g.indices.filter((i) => i >= 0 && i < rows.length))].map((i) => rows[i]);
        const key = g.key.toLowerCase().replace(/[^a-z_]/g, "_").slice(0, 40);
        if (ids.length < 5 || existingKeys.has(key)) continue;
        if (/(malatt|sintom|farmac|tumor|diagnos)/i.test(`${g.name} ${g.description}`)) continue;
        await q.all("update category_proposals set status = 'rejected' where key = $1 and status = 'pending'", [key]);
        const row = await q.one<{ id: string }>(
          "insert into category_proposals (key, name, description, examples, people_count, barrier_ids, generated_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
          [key, g.name, g.description, JSON.stringify(g.examples.slice(0, 3)), new Set(ids.map((r) => r.citizen_id)).size, ids.map((r) => r.id), engine === "claude" ? "insight_agent" : "regole"],
        );
        out.push({ id: row!.id, key, name: g.name, people: new Set(ids.map((r) => r.citizen_id)).size });
      }
      await emit(q, { type: "insight.proposals", summary: `Insight Agent: ${out.length} nuove categorie proposte da ${rows.length} risposte libere${engine === "regole" ? " (motore a regole)" : ""} · in attesa di approvazione`, agents: ["insight"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId, payload: { proposals: out } });
      return { proposals: out, analyzed: rows.length, engine };
    }),
  );
}

export async function decideProposal(user: SessionUser, id: string, decision: "approve" | "reject") {
  return withAgent("insight", async (q) => {
    const p = await q.one<{ id: string; key: string; name: string; description: string; status: string; barrier_ids: string[] }>("select id, key, name, description, status, barrier_ids from category_proposals where id = $1", [id]);
    if (!p) throw notFound("Proposta");
    if (p.status !== "pending") throw conflict("Proposta già decisa.");
    await q.all("update category_proposals set status = $2, decided_at = now(), decided_by = $3 where id = $1", [id, decision === "approve" ? "approved" : "rejected", user.id]);
    let moved = 0;
    if (decision === "approve") {
      await q.all("insert into barrier_categories (key, name, description, created_by) values ($1,$2,$3,'ai_proposal') on conflict (key) do nothing", [p.key, p.name, p.description]);
      const r = await q.all("update barriers set category_key = $1 where id = any($2::uuid[]) and category_key = 'altro' returning id", [p.key, p.barrier_ids]);
      moved = r.length;
    }
    await audit(q, { entity: "category_proposal", entityId: id, action: decision, after: { key: p.key, moved }, actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    await emit(q, { type: decision === "approve" ? "category.approved" : "category.rejected", summary: decision === "approve" ? `Categoria «${p.name}» approvata: ${moved} barriere riclassificate` : `Proposta «${p.name}» scartata`, agents: ["insight", "guardian"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId });
    return { id, status: decision, moved };
  });
}

// ───────────── Simulatore 20 giorni (documento di progetto, sez. 12) ─────────────
export const HYPOTHESES = [
  { key: "letter", label: "La lettera arriva ed è letta", value: 0.6, source: "Indagine Salute Donna 2026: 4 su 10 dicono di non averla ricevuta" },
  { key: "sms", label: "L'SMS viene letto (se c'è un cellulare)", value: 0.85, source: "Ipotesi del prototipo" },
  { key: "voice", label: "Risposta alla chiamata vocale", value: 0.55, source: "Ipotesi del prototipo (65% sopra i 65 anni)" },
  { key: "voice65", label: "Risposta alla chiamata vocale, over 65", value: 0.65, source: "Ipotesi del prototipo" },
  { key: "pharmacy", label: "Contatto tramite farmacia o medico", value: 0.4, source: "Ipotesi del prototipo" },
  { key: "volunteer", label: "Contatto tramite volontario", value: 0.5, source: "Ipotesi del prototipo" },
  { key: "liftLow", label: "Effetto dei promemoria telefonici (prudente)", value: 4.5, source: "Letteratura: +4,5 punti di adesione" },
  { key: "liftHigh", label: "Effetto dei promemoria telefonici (favorevole)", value: 8, source: "Letteratura: +8 punti di adesione" },
] as const;

const BASELINE: Record<string, number> = { Centro: 66, "Periferia Est": 56, Colline: 50, Litorale: 48 };

export async function simulate(user: SessionUser, seed = 20261202) {
  const people = await withSystem((q) =>
    q.all<{ id: string; birth_year: number; mobile: string | null; landline: string | null; district: string; pharmacy: string | null }>(
      "select c.id, c.birth_year, c.mobile, c.landline, c.district, c.pharmacy from citizens c join invitations i on i.citizen_id = c.id join prevention_campaigns pc on pc.id = i.campaign_id where pc.status = 'active'",
    ),
  );
  const barrierRates = await withSystem((q) => q.all<{ district: string; key: string; n: number }>("select district, category_key as key, count(*)::int n from barriers group by 1, 2"));
  const H = Object.fromEntries(HYPOTHESES.map((h) => [h.key, h.value])) as Record<string, number>;
  const year = new Date().getFullYear();
  const run = (mode: "letter" | "aida") => {
    const r = prng(seed);
    const state = people.map((p) => ({ p, reached: false, by: null as string | null, day: -1, attempts: 0, last: -10, next: 0 }));
    const daily: { day: number; reached: number; byChannel: Record<string, number> }[] = [];
    for (let d = 0; d < 20; d++) {
      for (const s of state) {
        if (s.reached) continue;
        if (d === 0) {
          if (r.chance(H.letter)) Object.assign(s, { reached: true, by: "lettera", day: 0 });
          continue;
        }
        if (mode === "letter") continue;
        // Cascata Aida: 1 contatto al giorno al massimo, pause 3/3/4 giorni, poi farmacia e volontari.
        if (d < s.next) continue;
        const age = year - s.p.birth_year;
        let ch: string;
        if (s.attempts >= 3 && d >= 18) ch = "volontario";
        else if (s.attempts >= 3) ch = s.p.pharmacy ? "farmacia" : "volontario";
        else if (s.p.mobile && s.attempts === 0) ch = "sms";
        else ch = "voce";
        const p = ch === "sms" ? H.sms : ch === "voce" ? (age >= 65 ? H.voice65 : H.voice) : ch === "farmacia" ? H.pharmacy : H.volunteer;
        s.attempts++;
        s.next = d + (ch === "voce" ? 4 : 3);
        if (r.chance(p)) Object.assign(s, { reached: true, by: ch, day: d });
      }
      const byChannel: Record<string, number> = {};
      for (const s of state) if (s.reached) byChannel[s.by!] = (byChannel[s.by!] ?? 0) + 1;
      daily.push({ day: d + 1, reached: state.filter((s) => s.reached).length, byChannel });
    }
    return { state, daily };
  };
  const letter = run("letter");
  const aida = run("aida");
  const districts = Object.keys(BASELINE).map((d) => {
    const inD = aida.state.filter((s) => s.p.district === d);
    const reachedL = letter.state.filter((s) => s.p.district === d && s.reached).length;
    const reachedA = inD.filter((s) => s.reached).length;
    return {
      district: d,
      people: inD.length,
      reachedLetter: reachedL,
      reachedAida: reachedA,
      baseline: BASELINE[d],
      prudent: Math.min(100, BASELINE[d] + H.liftLow),
      favorable: Math.min(100, BASELINE[d] + H.liftHigh),
      barriers: barrierRates.filter((b) => b.district === d).sort((a, b) => b.n - a.n).slice(0, 3),
    };
  });
  const final = aida.daily[aida.daily.length - 1];
  await withAgent("insight", (q) => emit(q, { type: "simulation.run", summary: `Simulazione 20 giorni: raggiunte ${final.reached} persone con Aida contro ${letter.daily[19].reached} con la sola lettera (scenario con ipotesi dichiarate)`, agents: ["insight", "outreach"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId, origin: "simulated" }));
  return {
    label: "Scenario con ipotesi dichiarate, non previsione",
    seed,
    people: people.length,
    hypotheses: HYPOTHESES,
    daily: aida.daily.map((x, i) => ({ day: x.day, aida: x.reached, letter: letter.daily[i].reached, byChannel: x.byChannel })),
    byChannel: final.byChannel,
    districts,
    totals: { letter: letter.daily[19].reached, aida: final.reached },
    generatedAt: addDays(new Date(), 0).toISOString(),
  };
}
