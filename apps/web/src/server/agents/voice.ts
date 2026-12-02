import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SessionUser } from "../auth";
import { claimsFor } from "../auth";
import { claude, claudeAvailable, describeClaudeError, FALLBACK_BETA, MODEL, textOf } from "../claude";
import { type Q, withAgent, withUser } from "../db";
import { badRequest, conflict, GuardianBlock, notFound } from "../errors";
import { emit, newCorrelation, notifyCitizen, openIntervention, track } from "../events";
import { assertCanContact, channelModeFor, screenOutput, screenText } from "../guardian";
import { linkCode, PROGRAM_LABEL, spokenTime, whenLong, dayLong, maskPhone } from "../util";
import { kbMatch, kbPrompt } from "./knowledge";
import type { AgentKey } from "./registry";
import { sendConfirmationSms, sendDelegateSms } from "../services/messaging";
import { appointmentForInvitation, confirmAppointment, findAlternatives, rescheduleAppointment, type SlotOption } from "../services/scheduling";
import { createSupportRequest } from "../services/community";
import { invalidateGroupStats } from "../services/outreach";
import { extractFactsFromCall } from "./memory";

/**
 * Voice Agent. Nel prototipo la telefonata è SIMULATA (nessun fornitore di telefonia): l'operatore,
 * o il copione dimostrativo, interpreta la persona. Le risposte di Aida sono generate da Claude con
 * funzioni verificate dal Guardian; se Claude non è disponibile si usa un motore a regole dichiarato.
 */

export interface TranscriptTurn {
  speaker: "aida" | "persona" | "sistema";
  text: string;
  at: string;
  functions?: string[];
  guardian?: string;
  engine?: "claude" | "regole" | "guardian" | "apertura";
}

export interface FunctionCall {
  name: string;
  input: Record<string, unknown>;
  ok: boolean;
  message: string;
  data?: unknown;
  agents: AgentKey[];
  at: string;
}

export interface CallState {
  callId: string;
  invitationId: string;
  citizenId: string;
  citizenName: string;
  phoneMasked: string;
  phoneType: "fisso" | "cellulare";
  state: string;
  mode: string;
  engine: string;
  engineNote: string | null;
  simulated: true;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  transcript: TranscriptTurn[];
  functions: FunctionCall[];
  appointment: { id: string; label: string; status: string; startsAt: string; siteName: string } | null;
  outcome: string | null;
}

/** Copione della demo (documento di progetto, sez. 15.2): le battute della persona. */
export const MARIA_SCRIPT = [
  "Sì, sono io.",
  "Guardi, io sto bene, non ne ho bisogno.",
  "Va bene, ma il martedì lavoro fino alle 18.",
  "Sì, il sabato va bene. Però lo mandate anche a mio figlio Luca? Se ne occupa lui.",
  "Sì.",
  "Grazie a lei, arrivederci.",
];
export const RULES_SCRIPT = ["Senta, ho un dolore al seno da qualche giorno, è grave?"];

interface CallCtx {
  invitationId: string;
  invitationStatus: string;
  citizenId: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  sex: string;
  district: string;
  landline: string | null;
  mobile: string | null;
  refName: string | null;
  refPhone: string | null;
  refRelation: string | null;
  program: string;
  campaignId: string;
  demoKey: string | null;
}

async function callContext(q: Q, invitationId: string): Promise<CallCtx> {
  const r = await q.one<Record<string, string | null>>(
    `select i.id, i.status, i.campaign_id, c.id as citizen_id, c.organization_id, c.first_name, c.last_name, c.sex, c.district, c.landline, c.mobile,
            c.reference_contact_name, c.reference_contact_phone, c.reference_contact_relation, pc.program, c.demo_key
     from invitations i join citizens c on c.id = i.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id where i.id = $1`,
    [invitationId],
  );
  if (!r) throw notFound("Invito");
  return {
    invitationId,
    invitationStatus: r.status!,
    citizenId: r.citizen_id!,
    organizationId: r.organization_id!,
    firstName: r.first_name!,
    lastName: r.last_name!,
    sex: r.sex!,
    district: r.district!,
    landline: r.landline,
    mobile: r.mobile,
    refName: r.reference_contact_name,
    refPhone: r.reference_contact_phone,
    refRelation: r.reference_contact_relation,
    program: r.program!,
    campaignId: r.campaign_id!,
    demoKey: r.demo_key,
  };
}

const honorific = (c: CallCtx) => (c.sex === "F" ? "la signora" : "il signor");

// ───────────── Prompt ─────────────
const STABLE_SYSTEM = `Sei Aida, l'assistente telefonico AUTOMATICO del Centro Screening dell'ASL Demo, un servizio sanitario pubblico (immaginario, per una dimostrazione). Chiami per un invito già inviato. Ti sei già presentata come assistente automatico all'inizio della chiamata.

COSA PUOI FARE (usa le funzioni, non inventare mai date o esiti):
- Se l'appuntamento va bene: usa conferma_appuntamento e ripeti data, ora e sede.
- Se non va bene: se la persona ha già indicato un vincolo (es. "lavoro il martedì fino alle 18"), NON fare domande aperte: usa subito trova_date (sabato_ok = true se il vincolo riguarda i giorni feriali) e proponi UNA SOLA data, la migliore (preferibilmente un sabato vicino a casa), chiedendo "Le andrebbe…?". Solo se la rifiuta proponi la seconda. Se non ha indicato nulla, chiedi quale giorno e momento preferisce e se il sabato andrebbe bene. Date sempre scritte per esteso.
- Un sì generico ("sì", "va bene", "il sabato va bene") dopo una proposta vale come accettazione della data appena proposta (la prima, se ne hai dette due).
- Appena la persona accetta una data proposta, usa SUBITO sposta_appuntamento con il suo slot_id (solo slot_id restituiti da trova_date), anche se nella stessa frase chiede altro; poi occupati dell'altra richiesta.
- Non chiudere la chiamata finché l'appuntamento non è confermato, spostato, rifiutato o segnato come già fatto.
- Se l'ha già fatto: usa segna_gia_fatto e ringrazia.
- Se non vuole venire: chiedi UNA sola volta, con gentilezza, il motivo. Usa registra_barriera con la frase esatta della persona.
  Se il motivo è "non ne ho bisogno/sto bene", orari, trasporto, paura o lingua, offri UNA sola volta la risposta adatta. Se dice ancora di no, rispetta la scelta e saluta.
- Se vuole che se ne occupi un familiare: se c'è un contatto di riferimento chiedi se usare quel numero; altrimenti chiedi nome e numero e ripeti il numero cifra per cifra chiedendo conferma. Poi usa aggiungi_delegato.
- Se non ha chi la accompagna: usa richiedi_accompagnamento (l'associazione di volontariato può aiutare) oltre a registra_barriera.
- Se vuole parlare con una persona: usa richiedi_operatore.

DOMANDE: rispondi solo con le informazioni della base di conoscenza qui sotto, in parole semplici, citando la fonte ("lo dice il Ministero della Salute"). Se la risposta non c'è: "Questo è meglio chiederlo al suo medico di famiglia."

LIMITI, SEMPRE:
- Non fare diagnosi, non valutare la situazione personale, non interpretare sintomi o esami. Mai frasi come "nel suo caso".
- Sintomi o disturbi: "Ne parli con il suo medico. Se è un'emergenza chiami subito il 112."
- Non parlare di farmaci, integratori o vaccini e non consigliarli.
- Non insistere più di una volta. Non chiedere informazioni sulla salute. Non parlare di prezzi, prodotti o aziende.
- Se risponde un'altra persona, non dire di che esame si tratta.

STILE: dai del lei. Frasi brevi, una domanda alla volta, al massimo due o tre frasi per risposta. Date per esteso ("sabato 19 dicembre alle 9 e mezza"). Testo semplice senza elenchi, senza markdown, senza emoji: viene letto da una voce sintetica.

CHIUSURA: quando tutto è sistemato riepiloga data, ora, sede e cosa portare (tessera sanitaria e, se li ha, gli esami precedenti), di' che riceverà un promemoria il giorno prima, ringrazia e saluta.

BASE DI CONOSCENZA (bozza da fonti ufficiali):
${kbPrompt()}`;

const BARRIER_KEYS = ["non_ricevuto", "non_serve", "orario", "trasporto", "paura", "lingua", "dimenticanza", "familiare", "fatto_fuori", "altro"] as const;

const TOOLS: Anthropic.Beta.BetaTool[] = [
  { name: "conferma_appuntamento", description: "Conferma l'appuntamento attuale della persona. Restituisce data, ora e sede da ripetere.", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  {
    name: "trova_date",
    description: "Cerca posti liberi nella sede più vicina, poi nelle altre, secondo le preferenze. Restituisce al massimo 3 proposte con slot_id.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        giorno_settimana: { anyOf: [{ type: "string", enum: ["lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato"] }, { type: "null" }], description: "Giorno preferito, se indicato" },
        momento: { anyOf: [{ type: "string", enum: ["mattina", "pomeriggio", "sera"] }, { type: "null" }] },
        sabato_ok: { type: ["boolean", "null"], description: "true se il sabato va bene, false se no, null se non detto" },
      },
      required: ["giorno_settimana", "momento", "sabato_ok"],
      additionalProperties: false,
    },
  },
  { name: "sposta_appuntamento", description: "Sposta l'appuntamento su uno slot_id restituito da trova_date in questa chiamata.", strict: true, input_schema: { type: "object", properties: { slot_id: { type: "string" } }, required: ["slot_id"], additionalProperties: false } },
  {
    name: "registra_barriera",
    description: "Registra il motivo organizzativo per cui la persona non può o non vuole venire (mai informazioni cliniche).",
    strict: true,
    input_schema: { type: "object", properties: { categoria: { type: "string", enum: [...BARRIER_KEYS] }, frase: { type: "string", description: "Frase esatta della persona" } }, required: ["categoria", "frase"], additionalProperties: false },
  },
  {
    name: "aggiungi_delegato",
    description: "Registra un familiare come delegato per l'appuntamento e gli invia un SMS con il link. Usare solo dopo conferma esplicita della persona.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { nome: { type: "string" }, numero: { type: ["string", "null"] }, usa_contatto_di_riferimento: { type: "boolean" } },
      required: ["nome", "numero", "usa_contatto_di_riferimento"],
      additionalProperties: false,
    },
  },
  { name: "segna_gia_fatto", description: "La persona ha già fatto l'esame fuori dal programma.", strict: true, input_schema: { type: "object", properties: { quando: { type: ["string", "null"] } }, required: ["quando"], additionalProperties: false } },
  { name: "richiedi_operatore", description: "Crea un compito per un operatore umano che richiamerà la persona.", strict: true, input_schema: { type: "object", properties: { motivo: { type: "string" } }, required: ["motivo"], additionalProperties: false } },
  { name: "richiedi_accompagnamento", description: "Inoltra all'associazione di volontariato collegata una richiesta di accompagnamento all'appuntamento.", strict: true, input_schema: { type: "object", properties: { nota: { type: "string" } }, required: ["nota"], additionalProperties: false } },
];

function callData(ctx: CallCtx, appt: { label: string; startsAt: string; siteName: string; siteAddress: string } | null) {
  return `DATI DELLA CHIAMATA
Persona: ${honorific(ctx)} ${ctx.firstName} ${ctx.lastName}. Telefono: ${ctx.mobile ? "cellulare" : "solo fisso"}.
Programma: ${PROGRAM_LABEL[ctx.program] ?? ctx.program}.
Appuntamento attuale: ${appt ? `${dayLong(appt.startsAt)} alle ${spokenTime(appt.startsAt)}, presso ${appt.siteName}, ${appt.siteAddress}` : "nessuno"}.
Contatto di riferimento già registrato: ${ctx.refName ? `${ctx.refName} (${ctx.refRelation ?? "familiare"})` : "nessuno"}.
Apertura già detta: «Buongiorno, sono l'assistente automatico del Centro Screening dell'ASL Demo. Parlo con ${honorific(ctx)} ${ctx.firstName} ${ctx.lastName}?»`;
}

// ───────────── Avvio ─────────────
export async function startCall(user: SessionUser, invitationId: string, opts: { mode?: "interattiva" | "copione"; override?: string } = {}): Promise<CallState> {
  const visible = await withUser(claimsFor(user), (q) => q.one<{ id: string }>("select id from invitations where id = $1", [invitationId]));
  if (!visible) throw notFound("Invito");
  const callId = await withAgent("voice", async (q) => {
    const ctx = await callContext(q, invitationId);
    const corr = newCorrelation();
    await track(q, "guardian", "verifica_contatto", { invitationId }, () => assertCanContact(q, { citizenId: ctx.citizenId, invitationId, channel: "voce", override: opts.override ? { reason: opts.override, actor: user } : null }), { correlationId: corr });
    const phone = ctx.landline ?? ctx.mobile;
    const mode = channelModeFor(phone);
    if (!mode.allowed) throw new GuardianBlock("numero_assente", "Nessun numero di telefono disponibile per questa persona.");
    await track(q, "outreach", "scelta_canale", { invitationId }, async () => ({ channel: "voce", phone: ctx.landline ? "fisso" : "cellulare" }), { correlationId: corr });
    const opening = `Buongiorno, sono l'assistente automatico del Centro Screening dell'ASL Demo. Parlo con ${honorific(ctx)} ${ctx.firstName} ${ctx.lastName}?`;
    const transcript: TranscriptTurn[] = [
      { speaker: "sistema", text: `Telefonata simulata verso ${ctx.landline ? "telefono fisso" : "cellulare"} ${maskPhone(phone)} · nessuna chiamata reale.`, at: new Date().toISOString() },
      { speaker: "aida", text: opening, at: new Date().toISOString(), engine: "apertura" },
    ];
    const ce = await q.one<{ id: string }>(
      `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, transcript, origin, meta, created_by, summary)
       values ($1,$2,$3,'voce','out','in_corso',$4,$5,$6,$7,'Telefonata di Aida in corso') returning id`,
      [ctx.citizenId, invitationId, ctx.campaignId, JSON.stringify(transcript), ctx.demoKey ? "demo" : "simulated", JSON.stringify({ hour: new Date().getHours(), simulated: true, correlationId: corr, phoneType: ctx.landline ? "fisso" : "cellulare", operator: user.displayName }), user.id],
    );
    await q.all("insert into voice_sessions (contact_event_id, invitation_id, mode, engine) values ($1,$2,$3,$4)", [ce!.id, invitationId, opts.mode ?? "interattiva", claudeAvailable() ? "claude" : "regole"]);
    await q.all("update invitations set last_contact_at = now() where id = $1", [invitationId]);
    invalidateGroupStats();
    await emit(q, {
      type: "call.started",
      summary: `Aida chiama ${ctx.firstName} ${ctx.lastName} (${ctx.landline ? "fisso" : "cellulare"}) · telefonata simulata`,
      agents: ["orchestrator", "guardian", "outreach", "voice"],
      actorKind: "operator",
      actorId: user.id,
      citizenId: ctx.citizenId,
      invitationId,
      organizationId: ctx.organizationId,
      correlationId: corr,
      origin: ctx.demoKey ? "real" : "simulated",
      payload: { callId: ce!.id, simulated: true, mode: opts.mode ?? "interattiva", text: opening },
    });
    return ce!.id;
  }, claimsFor(user));
  return getCall(user, callId);
}

// ───────────── Lettura ─────────────
export async function getCall(user: SessionUser, callId: string): Promise<CallState> {
  const visible = await withUser(claimsFor(user), (q) => q.one("select contact_event_id from voice_sessions where contact_event_id = $1", [callId]));
  if (!visible) throw notFound("Telefonata");
  return withAgent("voice", (q) => loadCall(q, callId));
}

async function loadCall(q: Q, callId: string): Promise<CallState> {
  const r = await q.one<{
    id: string; invitation_id: string; citizen_id: string; first_name: string; last_name: string; landline: string | null; mobile: string | null;
    state: string; mode: string; engine: string; started_at: string; ended_at: string | null; transcript: TranscriptTurn[]; functions_called: FunctionCall[]; outcome: string; duration_s: number | null; meta: Record<string, unknown>;
  }>(
    `select ce.id, vs.invitation_id, ce.citizen_id, c.first_name, c.last_name, c.landline, c.mobile, vs.state, vs.mode, vs.engine, vs.started_at, vs.ended_at,
            ce.transcript, vs.functions_called, ce.outcome, ce.duration_s, ce.meta
     from voice_sessions vs join contact_events ce on ce.id = vs.contact_event_id join citizens c on c.id = ce.citizen_id where vs.contact_event_id = $1`,
    [callId],
  );
  if (!r) throw notFound("Telefonata");
  const a = await q.one<{ id: string; starts_at: string; status: string; site_name: string }>(
    "select a.id, a.starts_at, a.status, s.name as site_name from appointments a join sites s on s.id = a.site_id where a.invitation_id = $1 order by a.created_at desc limit 1",
    [r.invitation_id],
  );
  return {
    callId: r.id,
    invitationId: r.invitation_id,
    citizenId: r.citizen_id,
    citizenName: `${r.first_name} ${r.last_name}`,
    phoneMasked: maskPhone(r.landline ?? r.mobile),
    phoneType: r.landline ? "fisso" : "cellulare",
    state: r.state,
    mode: r.mode,
    engine: r.engine,
    engineNote: (r.meta?.engineNote as string) ?? null,
    simulated: true,
    startedAt: new Date(r.started_at).toISOString(),
    endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : null,
    durationS: r.duration_s ?? Math.round((Date.now() - new Date(r.started_at).getTime()) / 1000),
    transcript: r.transcript ?? [],
    functions: r.functions_called ?? [],
    appointment: a ? { id: a.id, label: whenLong(a.starts_at) + ", " + a.site_name, status: a.status, startsAt: new Date(a.starts_at).toISOString(), siteName: a.site_name } : null,
    outcome: r.outcome,
  };
}

// ───────────── Turno di conversazione ─────────────
export async function callTurn(user: SessionUser, callId: string, text: string): Promise<CallState> {
  const clean = text.trim().slice(0, 600);
  if (!clean) throw badRequest("Battuta vuota.");
  const visible = await withUser(claimsFor(user), (q) => q.one("select contact_event_id from voice_sessions where contact_event_id = $1", [callId]));
  if (!visible) throw notFound("Telefonata");
  const loaded = await withAgent("voice", async (q) => {
    const s = await q.one<{ invitation_id: string; state: string; engine: string; llm_messages: Anthropic.Beta.BetaMessageParam[]; functions_called: FunctionCall[]; transcript: TranscriptTurn[]; meta: Record<string, unknown> }>(
      `select vs.invitation_id, vs.state, vs.engine, vs.llm_messages, vs.functions_called, ce.transcript, ce.meta from voice_sessions vs join contact_events ce on ce.id = vs.contact_event_id where vs.contact_event_id = $1`,
      [callId],
    );
    if (!s) throw notFound("Telefonata");
    if (s.state === "conclusa" || s.state === "interrotta") throw conflict("La telefonata è già conclusa.");
    const ctx = await callContext(q, s.invitation_id);
    const appt = await appointmentForInvitation(q, s.invitation_id).catch(() => null);
    return { s, ctx, appt };
  });
  const { s, ctx } = loaded;
  const corr = (s.meta?.correlationId as string) ?? null;
  const transcript = [...(s.transcript ?? []), { speaker: "persona" as const, text: clean, at: new Date().toISOString() }];
  const functions: FunctionCall[] = [...(s.functions_called ?? [])];
  let messages: Anthropic.Beta.BetaMessageParam[] = [...(s.llm_messages ?? [])];
  let reply = "";
  let engine: TranscriptTurn["engine"] = "claude";
  let guardianNote: string | undefined;
  let engineNote: string | null = (s.meta?.engineNote as string) ?? null;
  const before = functions.length;

  const screen = screenText(clean, "lei");
  if (screen) {
    // Regola di protezione deterministica: nessuna chiamata al modello per richieste cliniche o emergenze.
    reply = screen.reply;
    engine = "guardian";
    guardianNote = screen.kind;
    messages.push({ role: "user", content: clean }, { role: "assistant", content: [{ type: "text", text: reply }] });
    await withAgent("guardian", async (q) => {
      await emit(q, { type: "guardian.clinical", summary: screen.kind === "emergency" ? "Guardian: possibile emergenza → indicato il 112" : "Guardian: domanda clinica → rimandata al medico di famiglia", agents: ["voice", "guardian"], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, payload: { kind: screen.kind } });
      if (screen.kind === "emergency") await openIntervention(q, { kind: "clinica", priority: "alta", reason: "Durante la chiamata la persona ha descritto una possibile emergenza: verificare subito.", citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, createdBy: "guardian" });
    });
  } else if (s.engine === "claude" && claudeAvailable()) {
    try {
      const out = await claudeTurn(ctx, corr, messages, clean, functions);
      reply = out.reply;
      messages = out.messages;
    } catch (e) {
      engineNote = `Claude non disponibile (${describeClaudeError(e)}): risposta dal motore a regole.`;
      console.warn("[aida] voice fallback:", engineNote);
      const out = await rulesTurn(ctx, corr, transcript, clean, functions);
      reply = out.reply;
      engine = "regole";
      messages = transcript
        .filter((x) => x.speaker !== "sistema")
        .slice(1)
        .map((x) => ({ role: x.speaker === "aida" ? ("assistant" as const) : ("user" as const), content: x.text }));
      messages.push({ role: "assistant", content: reply });
    }
  } else {
    const out = await rulesTurn(ctx, corr, transcript, clean, functions);
    reply = out.reply;
    engine = "regole";
  }

  const checked = screenOutput(reply, "lei");
  if (!checked.ok) guardianNote = "output_filtrato";
  const newFns = functions.slice(before).map((f) => f.name);
  transcript.push({ speaker: "aida", text: checked.text, at: new Date().toISOString(), functions: newFns, guardian: guardianNote, engine });

  await withAgent("voice", async (q) => {
    await q.all("update voice_sessions set llm_messages = $2, functions_called = $3 where contact_event_id = $1", [callId, JSON.stringify(messages), JSON.stringify(functions)]);
    await q.all("update contact_events set transcript = $2, meta = meta || $3::jsonb where id = $1", [callId, JSON.stringify(transcript), JSON.stringify({ engineNote })]);
    await emit(q, { type: "call.turn", summary: `Aida: «${checked.text.slice(0, 110)}${checked.text.length > 110 ? "…" : ""}»`, agents: ["voice", ...(newFns.length ? (["scheduling"] as AgentKey[]) : [])], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin: ctx.demoKey ? "real" : "simulated", payload: { callId, persona: clean, aida: checked.text, functions: newFns, engine } });
  });
  return getCall(user, callId);
}

async function claudeTurn(ctx: CallCtx, corr: string | null, history: Anthropic.Beta.BetaMessageParam[], text: string, functions: FunctionCall[]) {
  // Il prompt di sistema resta identico per tutta la chiamata (i blocchi di ragionamento sono legati ad esso):
  // i dati della chiamata viaggiano nel primo messaggio, gli aggiornamenti nei risultati delle funzioni.
  let first = text;
  if (!history.length) {
    const appt = await withAgent("voice", (q) => appointmentForInvitation(q, ctx.invitationId).catch(() => null));
    const data = callData(ctx, appt ? { label: whenLong(appt.starts_at), startsAt: appt.starts_at, siteName: appt.site_name, siteAddress: appt.site_address } : null);
    first = `${data}\n\nLa persona risponde: «${text}»`;
  }
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: first }];
  for (let i = 0; i < 5; i++) {
    const resp = await claude().beta.messages.create({
      model: MODEL(),
      max_tokens: 4000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: STABLE_SYSTEM, cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      messages,
    });
    messages.push({ role: "assistant", content: resp.content as Anthropic.Beta.BetaContentBlockParam[] });
    if (resp.stop_reason === "refusal") return { reply: "Mi scusi, per questa richiesta la faccio richiamare da una persona del centro.", messages };
    const uses = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (!uses.length) return { reply: textOf(resp.content) || "Mi scusi, può ripetere?", messages };
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      const r = await runVoiceTool(u.name, (u.input ?? {}) as Record<string, unknown>, ctx, corr, functions, text);
      results.push({ type: "tool_result", tool_use_id: u.id, content: r.message, is_error: !r.ok });
    }
    messages.push({ role: "user", content: results });
  }
  return { reply: "Le confermo quanto detto. Riceverà un promemoria il giorno prima. Buona giornata.", messages };
}

// ───────────── Funzioni dell'assistente (eseguite come aida_agent, validate dal Guardian) ─────────────
const WEEKDAY: Record<string, number> = { lunedi: 1, martedi: 2, mercoledi: 3, giovedi: 4, venerdi: 5, sabato: 6 };

function offeredSlots(functions: FunctionCall[]): SlotOption[] {
  const last = [...functions].reverse().find((f) => f.name === "trova_date" && f.ok);
  return ((last?.data as SlotOption[]) ?? []).slice(0, 3);
}

async function runVoiceTool(name: string, input: Record<string, unknown>, ctx: CallCtx, corr: string | null, functions: FunctionCall[], lastUtterance: string): Promise<FunctionCall> {
  const at = new Date().toISOString();
  const origin = ctx.demoKey ? "real" : "simulated";
  const record = (ok: boolean, message: string, agents: AgentKey[], data?: unknown): FunctionCall => {
    const fc = { name, input, ok, message, data, agents, at };
    functions.push(fc);
    return fc;
  };
  try {
    return await withAgent("voice", async (q) => {
      const appt = await appointmentForInvitation(q, ctx.invitationId);
      const fc = await (async (): Promise<FunctionCall> => {
        switch (name) {
          case "conferma_appuntamento": {
            const r = await confirmAppointment(q, appt.id, "voce", { kind: "agent", id: "voice" }, { from: "voice", correlationId: corr, origin });
            await sendConfirmationSms(q, { citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, label: `${whenLong(r.startsAt)}, ${r.siteName}`, address: r.siteAddress, correlationId: corr });
            return record(true, `Confermato: ${dayLong(r.startsAt)} alle ${spokenTime(r.startsAt)}, ${r.siteName}, ${r.siteAddress}. Ripetilo alla persona e chiudi la chiamata.`, ["voice", "scheduling"], r);
          }
          case "trova_date": {
            const wd = input.giorno_settimana ? WEEKDAY[String(input.giorno_settimana)] : null;
            const slots = await track(q, "scheduling", "cerca_disponibilita", input, () =>
              findAlternatives(q, appt, { weekday: wd ?? null, period: (input.momento as "mattina") ?? null, saturdayOk: (input.sabato_ok as boolean | null) ?? null, limit: 3 }),
              { from: "voice", correlationId: corr },
            );
            if (!slots.length) return record(true, "Nessun posto libero con queste preferenze. Chiedi un'altra preferenza oppure proponi di far richiamare un operatore.", ["voice", "scheduling"], []);
            const list = slots.map((s, i) => `${String.fromCharCode(65 + i)}) ${dayLong(s.startsAt)} alle ${spokenTime(s.startsAt)}, ${s.siteName} (${s.travelMinutes} minuti da casa) [slot_id: ${s.slotId}]`).join("\n");
            return record(true, `Posti liberi (proponi al massimo due, per esteso, senza dire lo slot_id):\n${list}`, ["voice", "scheduling"], slots);
          }
          case "sposta_appuntamento": {
            const offered = offeredSlots(functions);
            // Integrità: si può spostare solo su un posto effettivamente proposto in questa chiamata.
            if (!offered.some((o) => o.slotId === input.slot_id)) {
              return record(false, "Guardian: slot_id non proposto in questa chiamata. Usa prima trova_date e uno degli slot_id restituiti.", ["voice", "guardian"]);
            }
            const r = await rescheduleAppointment(q, appt.id, String(input.slot_id), "voce", { kind: "agent", id: "voice" }, { from: "voice", correlationId: corr, origin });
            await sendConfirmationSms(q, { citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, label: r.label, address: r.siteAddress, correlationId: corr });
            return record(true, `Spostato e confermato: ${dayLong(r.startsAt)} alle ${spokenTime(r.startsAt)}, ${r.siteName}, ${r.siteAddress}.`, ["voice", "scheduling"], r);
          }
          case "registra_barriera": {
            const cat = BARRIER_KEYS.includes(input.categoria as (typeof BARRIER_KEYS)[number]) ? String(input.categoria) : "altro";
            const frase = String(input.frase || lastUtterance).slice(0, 300);
            await q.all("insert into barriers (citizen_id, invitation_id, campaign_id, district, category_key, free_text, source) values ($1,$2,$3,$4,$5,$6,'voce')", [ctx.citizenId, ctx.invitationId, ctx.campaignId, ctx.district, cat, frase]);
            await emit(q, { type: "barrier.recorded", summary: `Barriera registrata (${cat.replace("_", " ")}) · distretto ${ctx.district}`, agents: ["voice", "insight"], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin, payload: { category: cat, text: frase } });
            const hint: Record<string, string> = {
              non_serve: "Risposta suggerita (una sola volta): lo screening serve proprio a chi sta bene, lo dice il Ministero della Salute.",
              orario: "Risposta suggerita: proponi un'altra data, anche il sabato (usa trova_date).",
              trasporto: "Risposta suggerita: proponi la sede più vicina e l'accompagnamento dei volontari.",
              paura: "Risposta suggerita: spiega in parole semplici come si svolge l'esame (base di conoscenza).",
              lingua: "Risposta suggerita: offri messaggi nella sua lingua e un mediatore (richiedi_operatore).",
            };
            return record(true, `Barriera registrata. ${hint[cat] ?? ""}`.trim(), ["voice", "insight"]);
          }
          case "aggiungi_delegato": {
            const useRef = Boolean(input.usa_contatto_di_riferimento);
            const phone = useRef ? ctx.refPhone : (input.numero as string | null);
            const nome = useRef ? ctx.refName ?? String(input.nome) : String(input.nome);
            if (!phone || phone.replace(/\D/g, "").length < 9) return record(false, "Numero non valido o mancante: chiedi il numero e ripetilo cifra per cifra.", ["voice", "guardian"]);
            const existing = await q.one<{ id: string }>("select id from authorized_delegates where citizen_id = $1 and status = 'active' and regexp_replace(coalesce(phone,''), '\\D', '', 'g') = $2", [ctx.citizenId, phone.replace(/\D/g, "")]);
            if (existing) return record(true, `${nome} è già registrato come delegato.`, ["voice", "guardian"]);
            const consent = await q.one<{ id: string }>(
              `insert into consents (citizen_id, subject_kind, subject_label, scopes, method, evidence) values ($1,'delegate',$2,$3,'voce',$4) returning id`,
              [ctx.citizenId, nome, ["appuntamenti_vedere", "appuntamenti_gestire", "supporto_richiedere", "notifiche"], `Consenso dato a voce durante la telefonata: «${lastUtterance.slice(0, 200)}»`],
            );
            const appUser = await q.one<{ id: string }>(
              "select u.id from app_users u join citizens c on c.id = u.citizen_id where regexp_replace(coalesce(c.mobile,''), '\\D', '', 'g') = $1 limit 1",
              [phone.replace(/\D/g, "")],
            );
            const code = linkCode();
            const del = await q.one<{ id: string }>(
              `insert into authorized_delegates (citizen_id, delegate_user_id, name, phone, relation, scopes, status, consent_id, link_code, created_via)
               values ($1,$2,$3,$4,$5,$6,'active',$7,$8,'voce') returning id`,
              [ctx.citizenId, appUser?.id ?? null, nome, phone, ctx.refRelation ?? "familiare", ["appuntamenti_vedere", "appuntamenti_gestire", "supporto_richiedere", "notifiche"], consent!.id, code],
            );
            await q.all("update consents set subject_id = $2 where id = $1", [consent!.id, del!.id]);
            const sms = await sendDelegateSms(q, { citizenId: ctx.citizenId, invitationId: ctx.invitationId, delegateName: nome, delegatePhone: phone, linkCode: code, organizationId: ctx.organizationId, correlationId: corr });
            if (appUser) {
              await q.all(`insert into notifications (user_id, citizen_id, kind, title, body, ref_type, ref_id) values ($1,$2,'percorso','Nuova delega',$3,'delegate',$4)`, [appUser.id, ctx.citizenId, `${ctx.firstName} ${ctx.lastName} ti ha indicato come delegato per i suoi appuntamenti di prevenzione.`, del!.id]);
            }
            await emit(q, { type: "delegate.added", summary: `${ctx.firstName} ha indicato ${nome} come delegato (consenso a voce registrato) · SMS ${sms.simulated ? "simulato" : "inviato"}`, agents: ["voice", "guardian", "community"], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin, payload: { delegateId: del!.id, name: nome, appLinked: Boolean(appUser) } });
            return record(true, `Delegato registrato: ${nome}. Gli è stato inviato un SMS con il link${appUser ? " e una notifica nell'app Aida" : ""}. Dillo alla persona e chiudi con il riepilogo.`, ["voice", "guardian", "community"], { delegateId: del!.id });
          }
          case "segna_gia_fatto": {
            await q.all("update invitations set status = 'gia_fatto', updated_at = now() where id = $1", [ctx.invitationId]);
            await q.all("update appointments set status = 'cancelled', updated_at = now() where id = $1", [appt.id]);
            if (appt.slot_id) await q.all("update slots set status = 'free' where id = $1", [appt.slot_id]);
            await q.all("insert into barriers (citizen_id, invitation_id, campaign_id, district, category_key, free_text, source) values ($1,$2,$3,$4,'fatto_fuori',$5,'voce')", [ctx.citizenId, ctx.invitationId, ctx.campaignId, ctx.district, lastUtterance.slice(0, 300)]);
            await emit(q, { type: "invitation.done_elsewhere", summary: `${ctx.firstName} ${ctx.lastName.charAt(0)}.: esame già fatto fuori dal programma · posto liberato, nessuna insistenza`, agents: ["voice", "scheduling"], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin });
            return record(true, "Registrato come già fatto. Ringrazia e saluta.", ["voice", "scheduling"]);
          }
          case "richiedi_operatore": {
            await openIntervention(q, { kind: "richiamata", reason: `Richiesta durante la chiamata: ${String(input.motivo).slice(0, 200)}`, citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, createdBy: "voice" });
            return record(true, "Compito creato: una persona del centro richiamerà entro due giorni lavorativi. Dillo alla persona.", ["voice", "orchestrator"]);
          }
          case "richiedi_accompagnamento": {
            const m = await q.one<{ association_id: string; name: string }>(
              "select m.association_id, a.name from association_memberships m join associations a on a.id = m.association_id where m.citizen_id = $1 and m.status = 'active' and 'richieste_supporto' = any(m.shared_scopes) limit 1",
              [ctx.citizenId],
            );
            if (!m) {
              await openIntervention(q, { kind: "accompagnamento", reason: "Chiede accompagnamento ma non è collegata a un'associazione: valutare con i volontari.", citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, createdBy: "voice" });
              return record(true, "Nessuna associazione collegata: è stato chiesto a un operatore di organizzare l'accompagnamento.", ["voice", "community"]);
            }
            await createSupportRequest(q, { citizenId: ctx.citizenId, associationId: m.association_id, kind: "accompagnamento", message: String(input.nota).slice(0, 400), appointmentId: appt.id, createdVia: "voce", requestedBy: null, correlationId: corr, from: "voice" });
            return record(true, `Richiesta di accompagnamento inoltrata a ${m.name}: un volontario la contatterà.`, ["voice", "community"]);
          }
          default:
            return record(false, `Funzione sconosciuta: ${name}`, ["voice"]);
        }
      })();
      await emit(q, { type: "call.function", summary: `Funzione ${name} → ${fc.ok ? "ok" : "rifiutata"}`, agents: fc.agents, citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin, payload: { name, input, ok: fc.ok } });
      return fc;
    });
  } catch (e) {
    const msg = e instanceof GuardianBlock || (e as { code?: string })?.code ? (e as Error).message : "Operazione non riuscita.";
    return record(false, `Errore: ${msg}`, ["voice", "guardian"]);
  }
}

// ───────────── Motore a regole (fallback dichiarato) ─────────────
async function rulesTurn(ctx: CallCtx, corr: string | null, transcript: TranscriptTurn[], text: string, functions: FunctionCall[]): Promise<{ reply: string }> {
  const t = text.toLowerCase();
  const aidaTurns = transcript.filter((x) => x.speaker === "aida");
  const lastAida = aidaTurns[aidaTurns.length - 1]?.text.toLowerCase() ?? "";
  const personaTurns = transcript.filter((x) => x.speaker === "persona").length;
  const did = (n: string) => functions.some((f) => f.name === n && f.ok);
  const appt = await withAgent("voice", (q) => appointmentForInvitation(q, ctx.invitationId));
  const when = `${dayLong(appt.starts_at)} alle ${spokenTime(appt.starts_at)}, a ${appt.site_name}`;
  const yes = /\b(s[iì]|certo|va bene|d'accordo|ok|perfetto|confermo|benissimo)\b/i.test(t);
  const closing = async (label: string, extra = "") => `Quindi ${label}. Porti la tessera sanitaria e, se li ha, gli esami precedenti.${extra} Le mandiamo un promemoria il giorno prima. Grazie e buona giornata.`;
  const currentLabel = async () => {
    const a = await withAgent("voice", (q) => appointmentForInvitation(q, ctx.invitationId));
    return `${dayLong(a.starts_at)} alle ${spokenTime(a.starts_at)}, ${a.site_name}`;
  };

  if (personaTurns === 1) {
    if (/(non c'è|non è in casa|sono (il|la) (figlio|figlia|marito))/i.test(t)) return { reply: `Grazie. Quando posso richiamare ${ctx.firstName}? In alternativa ${ctx.firstName} può indicarla come aiuto per l'appuntamento.` };
    return { reply: `La chiamo per il suo appuntamento di prevenzione gratuito: ${PROGRAM_LABEL[ctx.program]}, ${when}. Le va bene?` };
  }
  if (/(arrivederci|buona giornata|grazie a lei|ciao)/i.test(t) && (did("conferma_appuntamento") || did("sposta_appuntamento") || did("segna_gia_fatto"))) {
    return { reply: "Grazie a lei. Arrivederci." };
  }
  if (/gi[aà] fatt/.test(t)) {
    await runVoiceTool("segna_gia_fatto", { quando: null }, ctx, corr, functions, text);
    return { reply: "Grazie per avercelo detto, lo registriamo così non la disturbiamo più per questo invito. Buona giornata." };
  }
  if (/(operatore|persona vera|parlare con qualcuno)/.test(t)) {
    await runVoiceTool("richiedi_operatore", { motivo: text }, ctx, corr, functions, text);
    return { reply: "Certo. La richiamerà una persona del centro entro due giorni lavorativi. Buona giornata." };
  }
  if (/(figli[oa]|marito|nipote|mandatel|se ne occupa)/.test(t) && !did("aggiungi_delegato")) {
    let pre = "";
    const offered = offeredSlots(functions);
    if (offered.length && !did("sposta_appuntamento") && (yes || /sabato/.test(t))) {
      const pick = offered.find((o) => o.saturday && /sabato/.test(t)) ?? offered[0];
      await runVoiceTool("sposta_appuntamento", { slot_id: pick.slotId }, ctx, corr, functions, text);
      pre = `Perfetto, ho fissato ${dayLong(pick.startsAt)} alle ${spokenTime(pick.startsAt)}, ${pick.siteName}. `;
    }
    if (ctx.refName) return { reply: `${pre}Certo. Uso il numero di ${ctx.refName.split(" ")[0]} che abbiamo già?` };
    return { reply: `${pre}Certo. Mi dice il nome e il numero di telefono?` };
  }
  if (/(uso il numero|quel numero|numero (che abbiamo|registrato|già))/.test(lastAida) && yes && !did("aggiungi_delegato")) {
    await runVoiceTool("aggiungi_delegato", { nome: ctx.refName ?? "Familiare", numero: null, usa_contatto_di_riferimento: true }, ctx, corr, functions, text);
    if (!did("conferma_appuntamento") && !did("sposta_appuntamento")) await runVoiceTool("conferma_appuntamento", {}, ctx, corr, functions, text);
    return { reply: `Fatto: ${ctx.refName?.split(" ")[0] ?? "il suo familiare"} riceverà un messaggio con i dettagli. ${await closing(await currentLabel())}` };
  }
  if (/(non ne ho bisogno|sto bene|non mi serve|non serve)/.test(t)) {
    if (!did("registra_barriera")) await runVoiceTool("registra_barriera", { categoria: "non_serve", frase: text }, ctx, corr, functions, text);
    return { reply: "Capisco. Lo screening serve proprio a chi sta bene: trova i problemi quando sono piccoli e più facili da curare. Lo dice il Ministero della Salute. Vuole tenere l'appuntamento?" };
  }
  if (/(lavoro|non posso|impegn|non riesco|orari|quel giorno|non mi va bene)/.test(t)) {
    await runVoiceTool("registra_barriera", { categoria: "orario", frase: text }, ctx, corr, functions, text);
    const evening = /(sera|dopo le|fino alle 1[7-9])/.test(t);
    const fc = await runVoiceTool("trova_date", { giorno_settimana: null, momento: evening ? null : null, sabato_ok: true }, ctx, corr, functions, text);
    const slots = (fc.data as SlotOption[]) ?? [];
    if (!slots.length) return { reply: "Al momento non trovo altre date. La faccio richiamare da una persona del centro?" };
    const sat = slots.find((s) => s.saturday);
    const first = sat ?? slots[0];
    const second = slots.find((s) => s.slotId !== first.slotId);
    return { reply: `Le andrebbe ${first.saturday ? "un sabato mattina" : "un'altra data"}? Ho ${dayLong(first.startsAt)} alle ${spokenTime(first.startsAt)}, ${first.siteName}${first.travelMinutes <= 15 ? ", vicino a casa sua" : ""}.${second ? ` Oppure ${dayLong(second.startsAt)} alle ${spokenTime(second.startsAt)}, ${second.siteName}.` : ""}` };
  }
  const offered = offeredSlots(functions);
  if (offered.length && !did("sposta_appuntamento") && (yes || /sabato|prima|seconda|quella/.test(t))) {
    const pick = (/seconda|oppure/.test(t) ? offered[1] : null) ?? offered.find((o) => o.saturday && /sabato/.test(t)) ?? offered[0];
    await runVoiceTool("sposta_appuntamento", { slot_id: pick.slotId }, ctx, corr, functions, text);
    return { reply: await closing(`${dayLong(pick.startsAt)} alle ${spokenTime(pick.startsAt)}, ${pick.siteName}`) };
  }
  if (/(accompagn|non ho (nessuno|chi)|da sola|passaggio)/.test(t)) {
    await runVoiceTool("registra_barriera", { categoria: "altro", frase: text }, ctx, corr, functions, text);
    await runVoiceTool("richiedi_accompagnamento", { nota: text }, ctx, corr, functions, text);
    return { reply: "Capisco. Ho chiesto ai volontari dell'associazione di aiutarla con l'accompagnamento: la contatteranno loro. Vuole tenere l'appuntamento?" };
  }
  const kb = kbMatch(t);
  if (kb && kb.id !== "perche") return { reply: `${kb.answer} Lo dice ${kb.source.split(",")[0]}. Le va bene l'appuntamento?` };
  if (yes && !did("conferma_appuntamento") && !did("sposta_appuntamento")) {
    await runVoiceTool("conferma_appuntamento", {}, ctx, corr, functions, text);
    return { reply: await closing(await currentLabel()) };
  }
  if (/\bno\b|non voglio|non vengo|non mi interessa/.test(t)) {
    if (/motivo/.test(lastAida)) {
      await runVoiceTool("registra_barriera", { categoria: "altro", frase: text }, ctx, corr, functions, text);
      return { reply: "Rispetto la sua scelta. Se cambia idea può chiamare il Centro Screening. Buona giornata." };
    }
    return { reply: "Capisco. Vuole dirmi il motivo? Ci aiuta a migliorare il servizio." };
  }
  return { reply: `Mi scusi, non ho capito bene. Le va bene l'appuntamento di ${when}?` };
}

// ───────────── Chiusura ─────────────
export async function endCall(user: SessionUser, callId: string): Promise<CallState & { facts: unknown[] }> {
  const visible = await withUser(claimsFor(user), (q) => q.one("select contact_event_id from voice_sessions where contact_event_id = $1", [callId]));
  if (!visible) throw notFound("Telefonata");
  const info = await withAgent("voice", async (q) => {
    const s = await q.one<{ invitation_id: string; state: string; started_at: string; transcript: TranscriptTurn[]; meta: Record<string, unknown>; citizen_id: string }>(
      "select vs.invitation_id, vs.state, vs.started_at, ce.transcript, ce.meta, ce.citizen_id from voice_sessions vs join contact_events ce on ce.id = vs.contact_event_id where vs.contact_event_id = $1",
      [callId],
    );
    if (!s) throw notFound("Telefonata");
    if (s.state === "conclusa") return { already: true as const, s };
    const ctx = await callContext(q, s.invitation_id);
    const answered = (s.transcript ?? []).some((t) => t.speaker === "persona");
    const duration = Math.max(1, Math.round((Date.now() - new Date(s.started_at).getTime()) / 1000));
    await q.all("update voice_sessions set state = 'conclusa', ended_at = now() where contact_event_id = $1", [callId]);
    await q.all("update contact_events set outcome = $2, duration_s = $3, summary = $4 where id = $1", [callId, answered ? "risposto" : "nessuna_risposta", duration, answered ? "Telefonata di Aida: risposta" : "Telefonata di Aida: nessuna risposta"]);
    if (answered) await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'inviato'", [s.invitation_id]);
    invalidateGroupStats();
    const corr = (s.meta?.correlationId as string) ?? null;
    await emit(q, { type: "call.ended", summary: `Telefonata con ${ctx.firstName} ${ctx.lastName} conclusa · ${answered ? "risposta" : "nessuna risposta"} · ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`, agents: ["voice", "orchestrator", "memory", "outreach"], citizenId: ctx.citizenId, invitationId: ctx.invitationId, organizationId: ctx.organizationId, correlationId: corr, origin: ctx.demoKey ? "real" : "simulated", payload: { callId, durationS: duration } });
    await notifyCitizen(q, ctx.citizenId, { kind: "percorso", title: "Aggiornamento del percorso", body: `C'è un aggiornamento sul percorso di prevenzione di ${ctx.firstName}.`, refType: "invitation", refId: ctx.invitationId });
    return { already: false as const, s, ctx, corr, answered };
  });
  let facts: unknown[] = [];
  if (!info.already && info.answered) {
    // Memory Agent: estrazione dei soli fatti non clinici consentiti, con frase di origine.
    facts = await extractFactsFromCall(callId, info.ctx.citizenId, info.s.transcript ?? [], info.corr);
  }
  const state = await getCall(user, callId);
  return { ...state, facts };
}

void notifyCitizen;
