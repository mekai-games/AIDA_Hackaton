import "server-only";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { claude, claudeAvailable, describeClaudeError, FALLBACK_BETA, MODEL } from "../claude";
import { type Q, withAgent } from "../db";
import { audit, emit, track } from "../events";
import { screenText } from "../guardian";
import type { TranscriptTurn } from "./voice";

/**
 * Memory Agent (documento di progetto, sez. 11.4).
 * Campi ammessi: fascia oraria, canale preferito, lingua, esigenza di comunicazione, delegato, barriera, recapito.
 * Regole deterministiche applicate DOPO il modello:
 *  - mai dati clinici: se la persona li nomina si registra solo "domanda clinica, rimandata al medico";
 *  - si applicano da soli fascia oraria, canale ed esigenza di comunicazione con confidenza ≥ 0,8;
 *  - delegato, recapiti e lingua restano "da confermare" da parte di un operatore;
 *  - tutto finisce nel registro delle modifiche.
 */
const FIELDS = ["fascia_oraria", "canale_preferito", "lingua", "esigenza_comunicazione", "delegato", "barriera", "recapito"] as const;
const AUTO = new Set(["fascia_oraria", "canale_preferito", "esigenza_comunicazione"]);
const BANDS = ["mattina", "pomeriggio", "sera", "dopo_18"];
const CHANNELS = ["sms", "voce", "app"];
const NEEDS = ["parlare_lentamente", "frasi_brevi", "preferisce_testo", "ripetere_le_informazioni", "mediatore_linguistico"];

const FactSchema = z.object({
  facts: z.array(
    z.object({
      field: z.enum(FIELDS),
      value: z.string().describe("Valore normalizzato: per fascia_oraria uno tra mattina, pomeriggio, sera, dopo_18; per canale_preferito sms, voce o app; per esigenza_comunicazione parlare_lentamente, frasi_brevi, preferisce_testo, ripetere_le_informazioni, mediatore_linguistico; per delegato 'Nome (relazione)'."),
      source_quote: z.string().describe("Frase ESATTA pronunciata dalla persona, copiata dalla trascrizione"),
      confidence: z.number().describe("Da 0 a 1"),
    }),
  ),
});

type Fact = z.infer<typeof FactSchema>["facts"][number];

const SYSTEM = `Estrai da una trascrizione telefonica SOLO fatti organizzativi non clinici utili a contattare meglio la persona.
Campi ammessi: fascia_oraria, canale_preferito, lingua, esigenza_comunicazione, delegato, barriera, recapito.
Regole:
- Mai estrarre sintomi, malattie, farmaci, esami clinici o valutazioni di salute. Se compaiono, ignorali.
- source_quote deve essere la frase esatta della persona (non di Aida).
- Se una persona dice "lavoro fino alle 18", la fascia oraria è dopo_18.
- Se chiede di mandare le informazioni a un familiare, è un fatto "delegato".
- Confidenza bassa (<0,6) quando il fatto è implicito o ambiguo.
- Se non ci sono fatti, restituisci una lista vuota.`;

export async function extractFactsFromCall(contactEventId: string, citizenId: string, transcript: TranscriptTurn[], correlationId: string | null) {
  const personaLines = transcript.filter((t) => t.speaker === "persona").map((t) => t.text);
  let facts: Fact[] = [];
  let engine = "claude";
  if (claudeAvailable()) {
    try {
      const resp = await claude().beta.messages.parse({
        model: MODEL(),
        max_tokens: 8000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(FactSchema) },
        system: SYSTEM,
        messages: [{ role: "user", content: `Trascrizione:\n${transcript.filter((t) => t.speaker !== "sistema").map((t) => `${t.speaker === "aida" ? "AIDA" : "PERSONA"}: ${t.text}`).join("\n")}` }],
      });
      facts = resp.parsed_output?.facts ?? [];
    } catch (e) {
      engine = "regole";
      console.warn("[aida] memory fallback:", describeClaudeError(e));
      facts = rulesExtract(personaLines);
    }
  } else {
    engine = "regole";
    facts = rulesExtract(personaLines);
  }
  const clinicalLines = personaLines.filter((l) => screenText(l));
  return withAgent("memory", (q) =>
    track(q, "memory", "estrai_fatti", { contactEventId, n: facts.length, engine }, async () => {
      const saved: unknown[] = [];
      for (const f of facts) {
        // Validazione deterministica: la frase deve comparire davvero nelle battute della persona.
        const quote = f.source_quote.trim();
        const real = personaLines.some((l) => l.toLowerCase().includes(quote.toLowerCase().slice(0, 25)));
        // Una frase troppo breve ("Sì.") non basta a sostenere un fatto: si scarta.
        if (!real || screenText(quote) || quote.split(/\s+/).length < 3) continue;
        const normalized = normalize(f);
        const auto = AUTO.has(f.field) && f.confidence >= 0.8 && normalized.valid;
        saved.push(await saveFact(q, citizenId, contactEventId, f.field, normalized.value, quote, f.confidence, auto ? "applied" : "pending", engine));
      }
      if (clinicalLines.length) {
        saved.push(await saveFact(q, citizenId, contactEventId, "domanda_clinica", "domanda clinica, rimandata al medico", "— contenuto non registrato —", 1, "applied", "guardian"));
      }
      await emit(q, { type: "fact.extracted", summary: `Memory Agent: ${saved.length} fatti non clinici estratti dalla telefonata${engine === "regole" ? " (motore a regole)" : ""}`, agents: ["memory", "guardian", "outreach"], citizenId, correlationId, payload: { contactEventId, count: saved.length, engine } });
      return saved;
    }),
  );
}

function normalize(f: Fact): { value: string; valid: boolean } {
  const v = f.value.trim().toLowerCase();
  if (f.field === "fascia_oraria") return { value: v, valid: BANDS.includes(v) };
  if (f.field === "canale_preferito") return { value: v, valid: CHANNELS.includes(v) };
  if (f.field === "esigenza_comunicazione") return { value: v, valid: NEEDS.includes(v) };
  return { value: f.value.trim(), valid: true };
}

async function saveFact(q: Q, citizenId: string, ceId: string, field: string, value: string, quote: string, confidence: number, status: "applied" | "pending", engine: string) {
  const row = await q.one<{ id: string }>(
    `insert into extracted_facts (citizen_id, contact_event_id, field, value, source_quote, confidence, status, sensitive, extracted_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [citizenId, ceId, field, value, quote, Math.round(confidence * 100) / 100, status, ["delegato", "recapito", "lingua"].includes(field), engine === "guardian" ? "guardian" : engine === "claude" ? "memory_agent" : "regole"],
  );
  if (status === "applied") await applyFact(q, citizenId, field, value, "memory_agent");
  return { id: row!.id, field, value, quote, confidence, status };
}

export async function applyFact(q: Q, citizenId: string, field: string, value: string, actor: string) {
  const before = await q.one<Record<string, unknown>>("select * from contact_profiles where citizen_id = $1", [citizenId]);
  if (field === "fascia_oraria") await q.all("update contact_profiles set preferred_time_band = $2, updated_at = now(), updated_source = $3 where citizen_id = $1", [citizenId, value, actor]);
  else if (field === "canale_preferito") await q.all("update contact_profiles set preferred_channel = $2, contact_preference = case when $2 = 'sms' then 'testo' when $2 = 'voce' then 'telefono' else contact_preference end, updated_at = now(), updated_source = $3 where citizen_id = $1", [citizenId, value, actor]);
  else if (field === "esigenza_comunicazione") await q.all("update contact_profiles set communication_needs = array(select distinct unnest(communication_needs || array[$2::text])), updated_at = now(), updated_source = $3 where citizen_id = $1", [citizenId, value, actor]);
  else if (field === "lingua") await q.all("update contact_profiles set language = $2, updated_at = now(), updated_source = $3 where citizen_id = $1", [citizenId, value, actor]);
  else if (field === "delegato") await q.all("update contact_profiles set delegate_name = $2, updated_at = now(), updated_source = $3 where citizen_id = $1", [citizenId, value, actor]);
  else return;
  await audit(q, { entity: "contact_profile", entityId: citizenId, action: "aggiorna_profilo", field, before: before ? before[fieldColumn(field)] : null, after: value, actorKind: actor === "memory_agent" ? "ai" : "operator", actorId: actor });
}

const fieldColumn = (f: string) => ({ fascia_oraria: "preferred_time_band", canale_preferito: "preferred_channel", esigenza_comunicazione: "communication_needs", lingua: "language", delegato: "delegate_name" })[f] ?? f;

/** Fallback deterministico: poche regole trasparenti, confidenza prudente. */
export function rulesExtract(lines: string[]): Fact[] {
  const out: Fact[] = [];
  for (const l of lines) {
    const m = l.match(/(fino alle|dopo le)\s*(\d{1,2})/i);
    if (m) {
      const h = Number(m[2]);
      out.push({ field: "fascia_oraria", value: h >= 17 ? "dopo_18" : h >= 13 ? "pomeriggio" : "mattina", source_quote: l, confidence: 0.85 });
    } else if (/\b(di mattina|la mattina|in mattinata)\b/i.test(l)) out.push({ field: "fascia_oraria", value: "mattina", source_quote: l, confidence: 0.8 });
    const d = l.match(/(?:mio|mia)\s+(figlio|figlia|marito|nipote|sorella)\s+([A-ZÀ-Ý][a-zà-ÿ]+)?/);
    if (d || /mandatel/i.test(l)) out.push({ field: "delegato", value: d?.[2] ? `${d[2]} (${d[1]})` : `${d?.[1] ?? "familiare"}`, source_quote: l, confidence: 0.75 });
    if (/(parli|parlare) (piano|lentamente|più piano)/i.test(l)) out.push({ field: "esigenza_comunicazione", value: "parlare_lentamente", source_quote: l, confidence: 0.85 });
    if (/(meglio|preferisco) (un )?(messaggio|sms|scrivermi)/i.test(l)) out.push({ field: "canale_preferito", value: "sms", source_quote: l, confidence: 0.85 });
    if (/(non ho (nessuno|chi)|da sola|non guida)/i.test(l)) out.push({ field: "barriera", value: "accompagnamento", source_quote: l, confidence: 0.7 });
  }
  return out;
}
