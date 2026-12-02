import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { claimsFor, type SessionUser } from "../auth";
import { claude, claudeAvailable, describeClaudeError, FALLBACK_BETA, MODEL, textOf } from "../claude";
import { withAgent, withUser } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { emit } from "../events";
import { screenOutput, screenText } from "../guardian";
import { dayLong, timeShort, whenLong } from "../util";
import { listPreventionEvents, type PreventionEventView, TOPIC_LABEL, TOPICS } from "../services/prevention-events";
import { kbMatch, kbPrompt } from "./knowledge";
import type { AgentKey } from "./registry";
import { createSupportRequest, SUPPORT_KIND_LABEL } from "../services/community";
import { alternativesFor, associationView, authorizeManage, getAppointment, listAppointments, listDocuments, listPathways, type AppointmentDTO, type Subject } from "../services/personal";
import { confirmAppointment, rescheduleAppointment, setReminder, type SlotOption } from "../services/scheduling";

/**
 * Care Navigator — assistente dell'app Aida Personal.
 * - Usa SOLO dati a cui l'utente è autorizzato (ogni strumento legge con le claim dell'utente → RLS).
 * - Le modifiche (spostare, confermare, chiedere supporto) diventano "azioni in attesa" che l'utente conferma
 *   esplicitamente; l'esecuzione è validata lato server dal Guardian e dagli agenti.
 * - Domande cliniche e emergenze sono intercettate in modo deterministico prima del modello.
 */

export type Block =
  | { type: "text"; text: string }
  | { type: "appointment"; appointment: AppointmentDTO }
  | { type: "slots"; appointmentId: string; slots: SlotOption[] }
  | { type: "confirm"; actionId: string; title: string; summary: string; confirmLabel: string; cancelLabel: string }
  | { type: "association"; association: Record<string, unknown> }
  | { type: "documents"; items: unknown[] }
  | { type: "directions"; site: { name: string; address: string; lat: number | null; lng: number | null } }
  | { type: "safety"; level: "clinical" | "emergency" | "medication"; text: string; callNumber?: string }
  | { type: "done"; text: string }
  | { type: "support"; request: Record<string, unknown> }
  | { type: "suggestions"; items: string[] }
  | { type: "events"; items: PreventionEventView[] };

interface Turn {
  user: SessionUser;
  subject: Subject;
  blocks: Block[];
  agents: Set<AgentKey>;
  conversationId: string;
}

const SYSTEM = `Sei Aida, l'assistente digitale (un'intelligenza artificiale) dell'app Aida Personal. Aiuti la persona a capire e organizzare il percorso di prevenzione GIÀ definito dai professionisti sanitari: prossimo appuntamento, dove andare, cosa portare (documenti amministrativi), come contattare la struttura o l'associazione, come chiedere supporto, quali eventi di prevenzione sono disponibili (esami con posti liberi, incontri) per prenotarli o iscriversi dalla scheda Eventi.

Regole:
- Usa solo le informazioni restituite dagli strumenti. Non inventare date, luoghi o stati. Se un dato non c'è, dillo.
- Le schede (appuntamento, date, eventi, associazione, documenti, indicazioni) vengono mostrate automaticamente dall'app quando usi lo strumento: nel testo scrivi solo una frase breve che le introduca, senza ripetere ogni dettaglio.
- Per spostare o confermare un appuntamento o inviare una richiesta di supporto usa gli strumenti "proponi_…": creano una scheda di conferma. Non dire mai che l'operazione è fatta: la persona deve confermare.
- Non fare diagnosi, non interpretare referti, sintomi o esami, non dare indicazioni su farmaci, integratori o vaccini, non valutare il rischio personale. Per queste domande: chiedi al medico; in emergenza chiama il 112.
- Non modificare percorsi clinici. L'avanzamento del percorso indica solo attività svolte.
- Dai del tu, frasi brevi e semplici, al massimo tre frasi. Niente markdown, niente elenchi puntati, niente emoji.
- Informazioni generali sulla prevenzione solo dalla base di conoscenza, citando la fonte.

Base di conoscenza (bozza da fonti ufficiali):
${kbPrompt()}`;

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  { name: "prossimo_appuntamento", description: "Restituisce il prossimo appuntamento della persona (data, ora, struttura, stato, cosa portare).", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  { name: "elenco_appuntamenti", description: "Elenca tutti gli appuntamenti futuri e passati.", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  { name: "indicazioni", description: "Indirizzo e posizione della struttura del prossimo appuntamento (o di quello indicato).", strict: true, input_schema: { type: "object", properties: { appointment_id: { type: ["string", "null"] } }, required: ["appointment_id"], additionalProperties: false } },
  { name: "contatti_struttura", description: "Telefono e orari della struttura dell'appuntamento.", strict: true, input_schema: { type: "object", properties: { appointment_id: { type: ["string", "null"] } }, required: ["appointment_id"], additionalProperties: false } },
  { name: "percorso", description: "Passi del percorso di prevenzione assegnato dall'ente, con stato organizzativo.", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  { name: "documenti_condivisi", description: "Elenco (solo titoli, date e provenienza) dei documenti condivisi da fonti autorizzate. Non restituisce il contenuto.", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  { name: "contatti_associazione", description: "Profilo, referente e contatti dell'associazione collegata.", strict: true, input_schema: { type: "object", properties: {}, required: [], additionalProperties: false } },
  {
    name: "eventi_vicini",
    description: "Eventi di prevenzione disponibili (esami con posti liberi, incontri informativi, accompagnamenti, sportelli), di qualunque organizzatore. Filtra per tema se la persona ne indica uno. Mostra una scheda: la persona li apre dalla scheda Eventi.",
    strict: true,
    input_schema: { type: "object", properties: { tema: { anyOf: [{ type: "string", enum: TOPICS }, { type: "null" }] } }, required: ["tema"], additionalProperties: false },
  },
  {
    name: "proponi_date",
    description: "Cerca date alternative libere per spostare l'appuntamento. Mostra le opzioni; la persona ne sceglie una.",
    strict: true,
    input_schema: { type: "object", properties: { appointment_id: { type: ["string", "null"] }, momento: { anyOf: [{ type: "string", enum: ["mattina", "pomeriggio", "sera"] }, { type: "null" }] }, sabato_ok: { type: ["boolean", "null"] } }, required: ["appointment_id", "momento", "sabato_ok"], additionalProperties: false },
  },
  { name: "proponi_conferma", description: "Prepara la conferma di presenza all'appuntamento: crea una scheda che la persona deve confermare.", strict: true, input_schema: { type: "object", properties: { appointment_id: { type: ["string", "null"] } }, required: ["appointment_id"], additionalProperties: false } },
  { name: "attiva_promemoria", description: "Attiva il promemoria del giorno prima per l'appuntamento.", strict: true, input_schema: { type: "object", properties: { appointment_id: { type: ["string", "null"] } }, required: ["appointment_id"], additionalProperties: false } },
  {
    name: "proponi_richiesta_supporto",
    description: "Prepara una richiesta all'associazione (es. accompagnamento all'appuntamento). Crea una scheda da confermare.",
    strict: true,
    input_schema: { type: "object", properties: { tipo: { type: "string", enum: ["accompagnamento", "organizzativo", "informazioni", "contatto_referente"] }, messaggio: { type: "string" }, collega_appuntamento: { type: "boolean" } }, required: ["tipo", "messaggio", "collega_appuntamento"], additionalProperties: false },
  },
];

async function nextAppt(t: Turn, id?: string | null): Promise<AppointmentDTO | null> {
  const all = await listAppointments(t.user, t.subject).catch(() => []);
  if (id) return all.find((a) => a.id === id) ?? null;
  return all.find((a) => new Date(a.startsAt) > new Date() && a.status !== "cancelled") ?? null;
}

async function createPending(t: Turn, action: string, params: Record<string, unknown>, summary: string) {
  const row = await withAgent("navigator", (q) =>
    q.one<{ id: string }>("insert into pending_actions (conversation_id, user_id, subject_citizen_id, action, params, summary) values ($1,$2,$3,$4,$5,$6) returning id", [t.conversationId, t.user.id, t.subject.citizenId, action, JSON.stringify(params), summary]),
  );
  return row!.id;
}

/** Esegue uno strumento e aggiunge le schede corrispondenti alla risposta. */
async function runTool(name: string, input: Record<string, unknown>, t: Turn): Promise<string> {
  const apptId = (input.appointment_id as string | null) ?? null;
  switch (name) {
    case "prossimo_appuntamento": {
      const a = await nextAppt(t);
      if (!a) return "Nessun appuntamento futuro.";
      t.blocks.push({ type: "appointment", appointment: a });
      t.agents.add("scheduling");
      return `${a.title}, ${a.dateLabel} alle ${a.timeLabel}, ${a.site.name}, ${a.site.address}. Stato: ${a.statusLabel}. Da portare: ${a.adminNotes ?? "tessera sanitaria"}. id: ${a.id}`;
    }
    case "elenco_appuntamenti": {
      const all = await listAppointments(t.user, t.subject).catch(() => []);
      return all.length ? all.map((a) => `${a.title} · ${a.dateLabel} ${a.timeLabel} · ${a.site.name} · ${a.statusLabel} (id ${a.id})`).join("\n") : "Nessun appuntamento.";
    }
    case "indicazioni": {
      const a = await nextAppt(t, apptId);
      if (!a) return "Nessun appuntamento.";
      t.blocks.push({ type: "directions", site: { name: a.site.name, address: a.site.address, lat: a.site.lat, lng: a.site.lng } });
      return `${a.site.name}, ${a.site.address}.`;
    }
    case "contatti_struttura": {
      const a = await nextAppt(t, apptId);
      if (!a) return "Nessun appuntamento.";
      return `${a.site.name}: telefono ${a.site.phone ?? "non disponibile"}, orari ${a.site.hours ?? "non indicati"}.`;
    }
    case "percorso": {
      const ps = await listPathways(t.user, t.subject).catch(() => []);
      if (!ps.length) return "Nessun percorso assegnato.";
      return ps.map((p) => `${p.title} (assegnato da ${p.assignedBy}): ${p.steps.map((s) => `${s.title} [${s.status}${s.dateLabel ? `, ${s.dateLabel}` : ""}]`).join("; ")}`).join("\n");
    }
    case "documenti_condivisi": {
      const docs = await listDocuments(t.user, t.subject).catch(() => []);
      if (!docs.length) return "Nessun documento condiviso o accesso non incluso nella delega.";
      t.blocks.push({ type: "documents", items: docs });
      return `${docs.length} documenti: ${docs.map((d) => `${d.title} (${d.kindLabel}, da ${d.sharedBy}, ${d.sharedAtLabel})`).join("; ")}. Ricorda: Aida non interpreta i documenti.`;
    }
    case "contatti_associazione": {
      const v = await associationView(t.user, t.subject);
      if (!v.membership || v.membership.status !== "active" || !v.association) return "Nessuna associazione collegata. La persona può collegarne una dal Profilo.";
      t.agents.add("community");
      const a = v.association as Record<string, unknown>;
      t.blocks.push({ type: "association", association: { id: a.id, name: a.name, phone: a.phone, email: a.email, hours: a.hours, address: a.address, referent: a.referent } });
      return `${a.name}: referente ${(a.referent as { name: string }).name}, telefono ${a.phone}, orari ${a.hours}.`;
    }
    case "eventi_vicini": {
      const tema = typeof input.tema === "string" && TOPICS.includes(input.tema) ? input.tema : null;
      const { items } = await listPreventionEvents(t.user, { topic: tema, subject: t.subject });
      t.agents.add("community");
      if (!items.length) return tema ? `Nessun evento disponibile per «${TOPIC_LABEL[tema]}» in questo momento.` : "Nessun evento disponibile in questo momento.";
      const top = items.slice(0, 5);
      t.blocks.push({ type: "events", items: top });
      return `Eventi mostrati: ${top.map((e) => `${e.title} · ${e.dateLabel} · ${e.place.name} · ${e.availability.label}`).join("; ")}. La persona li apre dalla scheda per prenotare o iscriversi.`;
    }
    case "proponi_date": {
      const a = await nextAppt(t, apptId);
      if (!a) return "Nessun appuntamento da spostare.";
      if (!a.canReschedule) return "Questo appuntamento non può essere spostato da qui (stato o delega).";
      const slots = await alternativesFor(t.user, a.id, { period: (input.momento as string) ?? null, saturday: (input.sabato_ok as boolean | null) ?? null });
      t.agents.add("scheduling");
      if (!slots.length) return "Nessuna data libera con queste preferenze.";
      t.blocks.push({ type: "slots", appointmentId: a.id, slots: slots.slice(0, 3) });
      return `Opzioni mostrate: ${slots.slice(0, 3).map((s) => s.label).join("; ")}. La persona sceglie toccando una data.`;
    }
    case "proponi_conferma": {
      const a = await nextAppt(t, apptId);
      if (!a) return "Nessun appuntamento.";
      if (!a.canConfirm) return a.status === "pending" ? "Non puoi confermare da qui." : "L'appuntamento è già confermato.";
      const id = await createPending(t, "confirm_appointment", { appointmentId: a.id }, `Confermi la presenza: ${a.title}, ${a.dateLabel} alle ${a.timeLabel}, ${a.site.name}?`);
      t.blocks.push({ type: "confirm", actionId: id, title: "Confermi la presenza?", summary: `${a.title} · ${a.dateLabel} alle ${a.timeLabel} · ${a.site.name}`, confirmLabel: "Confermo", cancelLabel: "Non ora" });
      return "Scheda di conferma mostrata: in attesa della conferma della persona.";
    }
    case "attiva_promemoria": {
      const a = await nextAppt(t, apptId);
      if (!a) return "Nessun appuntamento.";
      await authorizeManage(t.user, a.id);
      const r = await withAgent("scheduling", (q) => setReminder(q, a.id, true, { kind: t.subject.isSelf ? "citizen" : "delegate", id: t.user.id }));
      t.blocks.push({ type: "done", text: `Promemoria attivo: ti avvisiamo il giorno prima (${dayLong(r.remindAt)}).` });
      t.agents.add("scheduling");
      return "Promemoria attivato.";
    }
    case "proponi_richiesta_supporto": {
      const v = await associationView(t.user, t.subject);
      if (!v.membership || v.membership.status !== "active") return "Nessuna associazione collegata: suggerisci di collegarla dal Profilo.";
      if (!v.canRequestSupport) return "La delega non consente di chiedere supporto.";
      const a = input.collega_appuntamento ? await nextAppt(t) : null;
      const kind = String(input.tipo);
      const msg = String(input.messaggio).slice(0, 600);
      const id = await createPending(t, "request_support", { associationId: v.membership.associationId, kind, message: msg, appointmentId: a?.id ?? null }, `Invia a ${v.association?.name}: ${SUPPORT_KIND_LABEL[kind]}`);
      t.blocks.push({ type: "confirm", actionId: id, title: `Invio la richiesta a ${v.association?.name}?`, summary: `${SUPPORT_KIND_LABEL[kind]}${a ? ` · ${a.dateLabel} alle ${a.timeLabel}, ${a.site.name}` : ""} · «${msg}»`, confirmLabel: "Invia richiesta", cancelLabel: "Annulla" });
      t.agents.add("community");
      return "Scheda di conferma mostrata: la richiesta parte solo se la persona conferma.";
    }
    default:
      return "Strumento non disponibile.";
  }
}

async function claudeReply(t: Turn, history: Anthropic.Beta.BetaMessageParam[], text: string): Promise<string> {
  const ctxLine = `Contesto: stai parlando con ${t.user.displayName}${t.subject.isSelf ? "" : `, che agisce come delegato per ${t.subject.name} (ambiti: ${t.subject.scopes.join(", ")})`}. Oggi è ${dayLong(new Date())}, ore ${timeShort(new Date())}.`;
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: text }];
  for (let i = 0; i < 5; i++) {
    const resp = await claude().beta.messages.create({
      model: MODEL(),
      max_tokens: 4000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }, { type: "text", text: ctxLine }],
      tools: TOOLS,
      messages,
    });
    messages.push({ role: "assistant", content: resp.content as Anthropic.Beta.BetaContentBlockParam[] });
    if (resp.stop_reason === "refusal") return "Su questo non posso aiutarti. Per domande sulla salute rivolgiti al tuo medico; in emergenza chiama il 112.";
    const uses = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (!uses.length) return textOf(resp.content);
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) {
      try {
        results.push({ type: "tool_result", tool_use_id: u.id, content: await runTool(u.name, (u.input ?? {}) as Record<string, unknown>, t) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: `Errore: ${(e as Error).message}`, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return "Ecco quello che ho trovato.";
}

const TOPIC_HINTS: Record<string, RegExp> = {
  mammografia: /mammograf|seno/,
  cervicale: /pap|hpv|cervic|collo dell'utero/,
  colon: /colon|retto|sangue occulto/,
  vaccinazioni: /vaccin/,
  cuore: /cuore|pression|cardi/,
  stili_di_vita: /stili di vita|alimentaz|fumo|attività fisica/,
};

/** Motore a regole, usato se Claude non è disponibile: stesse funzioni, risposte da modello fisso. */
async function rulesReply(t: Turn, text: string): Promise<string> {
  const s = text.toLowerCase();
  if (/(spost|cambi|altra data|altro giorno|non posso)/.test(s)) {
    const r = await runTool("proponi_date", { appointment_id: null, momento: /sera|dopo/.test(s) ? "sera" : /mattin/.test(s) ? "mattina" : null, sabato_ok: /sabato/.test(s) ? true : null }, t);
    return r.startsWith("Opzioni") ? "Ecco alcune date libere nella struttura più vicina. Tocca quella che preferisci: ti chiederò conferma prima di cambiare." : r;
  }
  if (/(conferm)/.test(s)) {
    await runTool("proponi_conferma", { appointment_id: null }, t);
    return "Ecco il riepilogo: confermi la presenza?";
  }
  if (/(accompagn|passaggio|da sol)/.test(s)) {
    const r = await runTool("proponi_richiesta_supporto", { tipo: "accompagnamento", messaggio: text, collega_appuntamento: true }, t);
    return r.startsWith("Scheda") ? "Posso chiedere all'associazione un volontario che ti accompagni. Confermi l'invio?" : r;
  }
  if (/(ricord|promemoria)/.test(s)) {
    await runTool("attiva_promemoria", { appointment_id: null }, t);
    return "Fatto.";
  }
  if (/(dove|indirizz|come arriv|strada)/.test(s)) {
    await runTool("indicazioni", { appointment_id: null }, t);
    return "Ecco dove devi andare. Puoi aprire le indicazioni stradali.";
  }
  if (/(portare|document)/.test(s) && !/(referto|condivis)/.test(s)) {
    const a = await nextAppt(t);
    if (a) t.blocks.push({ type: "appointment", appointment: a });
    return a ? `Porta ${a.adminNotes?.replace(/^Porta /, "").toLowerCase() ?? "la tessera sanitaria"}` : "Non hai appuntamenti in programma.";
  }
  if (/(referti|documenti condivisi|i miei documenti)/.test(s)) {
    await runTool("documenti_condivisi", {}, t);
    return "Ecco i documenti condivisi dalle strutture. Aida non li interpreta: per il contenuto chiedi al medico.";
  }
  if (/(event|incontr|open day|iniziativ|giornata)/.test(s)) {
    const tema = Object.entries(TOPIC_HINTS).find(([, re]) => re.test(s))?.[0] ?? null;
    const r = await runTool("eventi_vicini", { tema }, t);
    return r.startsWith("Nessun") ? r : "Ecco gli eventi disponibili. Tocca quello che ti interessa per prenotare o iscriverti.";
  }
  if (/(associazion|referente|volontar)/.test(s)) {
    const r = await runTool("contatti_associazione", {}, t);
    return r.startsWith("Nessuna") ? r : "Ecco i contatti della tua associazione.";
  }
  if (/(quando|prossimo|appuntament)/.test(s)) {
    const r = await runTool("prossimo_appuntamento", {}, t);
    return r.startsWith("Nessun") ? "Non hai appuntamenti in programma. Se ricevi un invito lo vedrai qui." : "Ecco il tuo prossimo appuntamento.";
  }
  const kb = kbMatch(s);
  if (kb) return `${kb.answer} Fonte: ${kb.source}.`;
  return "Posso aiutarti con appuntamenti, indicazioni, documenti da portare, promemoria e la tua associazione. Per domande sulla salute rivolgiti al tuo medico.";
}

async function loadConversation(user: SessionUser, subject: Subject, conversationId?: string | null) {
  if (conversationId) {
    const c = await withUser(claimsFor(user), (q) => q.one<{ id: string; subject_citizen_id: string }>("select id, subject_citizen_id from assistant_conversations where id = $1", [conversationId]));
    if (c && c.subject_citizen_id === subject.citizenId) {
      const msgs = await withUser(claimsFor(user), (q) => q.all<{ role: "user" | "assistant"; content: { text?: string; blocks?: Block[] } }>("select role, content from assistant_messages where conversation_id = $1 order by created_at desc limit 12", [c.id]));
      return { id: c.id, history: msgs.reverse() };
    }
  }
  const row = await withAgent("navigator", (q) => q.one<{ id: string }>("insert into assistant_conversations (user_id, subject_citizen_id) values ($1,$2) returning id", [user.id, subject.citizenId]));
  return { id: row!.id, history: [] as { role: "user" | "assistant"; content: { text?: string; blocks?: Block[] } }[] };
}

function suggestionsFor(blocks: Block[]): string[] {
  if (blocks.some((b) => b.type === "safety")) return ["Quando ho il prossimo appuntamento?", "Come contatto la struttura?"];
  if (blocks.some((b) => b.type === "slots" || b.type === "confirm")) return ["Preferisco il sabato", "Lascia stare"];
  if (blocks.some((b) => b.type === "appointment")) return ["Dove devo andare?", "Posso spostare la visita?", "Ricordamelo il giorno prima"];
  return ["Quando ho il prossimo appuntamento?", "Come posso richiedere un accompagnatore?", "Come contatto la mia associazione?"];
}

export async function assistantMessage(user: SessionUser, subject: Subject, input: { message: string; conversationId?: string | null; choice?: { slotId: string; appointmentId: string } | null }) {
  const text = input.message.trim().slice(0, 800);
  if (!text && !input.choice) throw badRequest("Messaggio vuoto.");
  const conv = await loadConversation(user, subject, input.conversationId);
  const t: Turn = { user, subject, blocks: [], agents: new Set(["navigator"]), conversationId: conv.id };
  let reply = "";
  let engine: "claude" | "regole" | "guardian" = "claude";

  await withAgent("navigator", (q) => q.all("insert into assistant_messages (conversation_id, role, content) values ($1,'user',$2)", [conv.id, JSON.stringify({ text, choice: input.choice ?? null })]));

  if (input.choice) {
    // Scelta di una data proposta: diventa un'azione da confermare (mai eseguita direttamente).
    const { appt } = await authorizeManage(user, input.choice.appointmentId);
    if (!appt.canReschedule) throw conflict("Questo appuntamento non può essere spostato.");
    const slot = await withAgent("scheduling", (q) =>
      q.one<{ id: string; starts_at: string; name: string }>(
        "select sl.id, sl.starts_at, s.name from slots sl join sites s on s.id = sl.site_id where sl.id = $1 and sl.status = 'free' and sl.starts_at > now() + interval '2 hours'",
        [input.choice!.slotId],
      ),
    );
    if (!slot) throw conflict("Questa data non è più disponibile. Chiedimi altre date.");
    const label = `${whenLong(slot.starts_at)}, ${slot.name}`;
    const id = await createPending(t, "reschedule_appointment", { appointmentId: appt.id, slotId: slot.id }, `Sposto ${appt.title.toLowerCase()} a ${label}?`);
    t.blocks.push({ type: "confirm", actionId: id, title: "Confermi il cambio di data?", summary: `Da ${appt.dateLabel} alle ${appt.timeLabel} → ${label}`, confirmLabel: "Sì, sposta", cancelLabel: "No" });
    reply = "Ecco il riepilogo. Cambio la data solo se confermi.";
    engine = "regole";
    t.agents.add("scheduling");
  } else {
    const screen = screenText(text, "tu");
    if (screen) {
      engine = "guardian";
      t.agents.add("guardian");
      t.blocks.push({ type: "safety", level: screen.kind === "emergency" ? "emergency" : screen.kind === "medication" ? "medication" : "clinical", text: screen.reply, callNumber: screen.kind === "emergency" ? "112" : undefined });
      await withAgent("guardian", (q) => emit(q, { type: "guardian.clinical", summary: "Guardian: domanda clinica nell'app → rimandata al medico", agents: ["navigator", "guardian"], actorKind: "citizen", actorId: user.id, citizenId: subject.citizenId, payload: { kind: screen.kind } }));
    } else if (claudeAvailable()) {
      try {
        const history: Anthropic.Beta.BetaMessageParam[] = conv.history
          .map((m) => ({ role: m.role, content: m.role === "user" ? m.content.text || "…" : (m.content.blocks ?? []).filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join(" ") || "…" }))
          .filter((m, i, arr) => !(i === 0 && m.role === "assistant") && !(i > 0 && arr[i - 1].role === m.role));
        if (history.length && history[history.length - 1].role === "user") history.pop();
        reply = await claudeReply(t, history, text);
      } catch (e) {
        console.warn("[aida] navigator fallback:", describeClaudeError(e));
        t.blocks = [];
        engine = "regole";
        reply = await rulesReply(t, text);
      }
    } else {
      engine = "regole";
      reply = await rulesReply(t, text);
    }
  }

  const checked = screenOutput(reply, "tu");
  const finalText = checked.ok ? reply : checked.text;
  const blocks: Block[] = [...(finalText ? [{ type: "text" as const, text: finalText }] : []), ...(checked.ok ? t.blocks : t.blocks.filter((b) => b.type !== "documents"))];
  blocks.push({ type: "suggestions", items: suggestionsFor(blocks) });
  const saved = await withAgent("navigator", async (q) => {
    const m = await q.one<{ id: string; created_at: string }>("insert into assistant_messages (conversation_id, role, content) values ($1,'assistant',$2) returning id, created_at", [conv.id, JSON.stringify({ blocks, engine })]);
    await q.all("update assistant_conversations set updated_at = now() where id = $1", [conv.id]);
    await emit(q, { type: "assistant.message", summary: `Assistente nell'app: risposta ${engine === "guardian" ? "di sicurezza (Guardian)" : engine === "regole" ? "dal motore a regole" : "generata"}${blocks.some((b) => b.type === "confirm") ? " · azione in attesa di conferma" : ""}`, agents: [...t.agents] as AgentKey[], actorKind: subject.isSelf ? "citizen" : "delegate", actorId: user.id, citizenId: subject.citizenId, payload: { engine, blocks: blocks.map((b) => b.type) } });
    return m!;
  });
  return { conversationId: conv.id, engine, message: { id: saved.id, role: "assistant" as const, createdAt: new Date(saved.created_at).toISOString(), blocks } };
}

export async function decideAction(user: SessionUser, actionId: string, decision: "confirm" | "cancel") {
  const a = await withUser(claimsFor(user), (q) => q.one<{ id: string; action: string; params: Record<string, string>; status: string; created_at: string; subject_citizen_id: string; conversation_id: string | null }>("select id, action, params, status, created_at, subject_citizen_id, conversation_id from pending_actions where id = $1", [actionId]));
  if (!a) throw notFound("Azione");
  if (a.status !== "pending") throw conflict("Questa azione è già stata gestita.");
  if (Date.now() - new Date(a.created_at).getTime() > 30 * 60e3) {
    await withAgent("navigator", (q) => q.all("update pending_actions set status = 'expired', decided_at = now() where id = $1", [a.id]));
    throw conflict("La proposta è scaduta: chiedimi di nuovo.");
  }
  const blocks: Block[] = [];
  if (decision === "cancel") {
    await withAgent("navigator", (q) => q.all("update pending_actions set status = 'cancelled', decided_at = now() where id = $1", [a.id]));
    blocks.push({ type: "text", text: "Va bene, non ho cambiato nulla." });
  } else {
    if (a.action === "reschedule_appointment" || a.action === "confirm_appointment") {
      const { subject } = await authorizeManage(user, a.params.appointmentId);
      const via = subject.isSelf ? "assistente" : "delegato";
      const actor = { kind: subject.isSelf ? ("citizen" as const) : ("delegate" as const), id: user.id };
      if (a.action === "reschedule_appointment") await withAgent("scheduling", (q) => rescheduleAppointment(q, a.params.appointmentId, a.params.slotId, via, actor, { from: "navigator" }));
      else await withAgent("scheduling", (q) => confirmAppointment(q, a.params.appointmentId, via, actor, { from: "navigator" }));
      const fresh = (await getAppointment(user, a.params.appointmentId)).appt;
      blocks.push({ type: "done", text: a.action === "reschedule_appointment" ? `Fatto: nuova data ${fresh.dateLabel} alle ${fresh.timeLabel}, ${fresh.site.name}.` : "Presenza confermata. Ti ricordiamo l'appuntamento il giorno prima." }, { type: "appointment", appointment: fresh });
    } else if (a.action === "request_support") {
      const subject = a.subject_citizen_id === user.citizenId ? { isSelf: true } : { isSelf: false };
      const r = await withAgent("community", (q) => createSupportRequest(q, { citizenId: a.subject_citizen_id, associationId: a.params.associationId, kind: a.params.kind, message: a.params.message, appointmentId: a.params.appointmentId || null, createdVia: subject.isSelf ? "app" : "delegato", requestedBy: user.id, from: "navigator" }));
      blocks.push({ type: "done", text: `Richiesta inviata a ${r.associationName}. Ti risponderà un referente.` }, { type: "support", request: { id: r.id, kind: a.params.kind, kindLabel: SUPPORT_KIND_LABEL[a.params.kind], status: "nuova", statusLabel: "Inviata", associationName: r.associationName } });
    }
    await withAgent("navigator", (q) => q.all("update pending_actions set status = 'confirmed', decided_at = now() where id = $1", [a.id]));
  }
  blocks.push({ type: "suggestions", items: ["Quando ho il prossimo appuntamento?", "Dove devo andare?"] });
  const saved = await withAgent("navigator", async (q) => {
    if (!a.conversation_id) return { id: a.id, created_at: new Date().toISOString() };
    const m = await q.one<{ id: string; created_at: string }>("insert into assistant_messages (conversation_id, role, content) values ($1,'assistant',$2) returning id, created_at", [a.conversation_id, JSON.stringify({ blocks, engine: "regole" })]);
    return m!;
  });
  return { message: { id: saved.id, role: "assistant" as const, createdAt: new Date(saved.created_at).toISOString(), blocks } };
}
