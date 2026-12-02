import type { Flusso, Nodo } from "@/components/aida/organismo/geometria";
import type { LiveEvent } from "./live";

/** Traduce un evento REALE del registro in un flusso visibile nell'organismo (chi parla con chi, e perché). */
const AGENTE: Record<string, Nodo> = { orchestrator: "aida", voice: "voice", outreach: "outreach", scheduling: "scheduling", memory: "memory", navigator: "navigator", community: "community", insight: "insight" };
const FUNZIONE: Record<string, string> = {
  conferma_appuntamento: "conferma l'appuntamento", trova_date: "cerca altre date", sposta_appuntamento: "sposta l'appuntamento", registra_barriera: "registra il motivo",
  aggiungi_delegato: "aggiunge il delegato", segna_gia_fatto: "segna già fatto", richiedi_operatore: "chiede un operatore", richiedi_accompagnamento: "chiede un accompagnamento",
};

function daAgenti(e: Pick<LiveEvent, "agents">): Nodo[] {
  const out: Nodo[] = [];
  for (const a of e.agents) {
    const n = AGENTE[a];
    if (n && out[out.length - 1] !== n) out.push(n);
  }
  return out;
}
const ingresso = (via?: unknown): Nodo | null => (via === "link" || via === "sms" ? "sms" : via === "app" || via === "assistente" || via === "delegato" ? "app" : via === "operatore" ? "operatore" : null);

export function flussoDaEvento(e: Pick<LiveEvent, "id" | "type" | "summary" | "agents" | "origin" | "actorKind" | "correlationId" | "payload" | "createdAt">): Flusso | null {
  const base = { id: `e${e.id}`, sessione: e.correlationId, origine: e.origin, testo: e.summary, ora: e.createdAt } as const;
  const p = e.payload ?? {};
  const mk = (percorso: Nodo[], etichetta?: string, extra: Partial<Flusso> = {}): Flusso | null =>
    percorso.length < 2 ? null : { ...base, percorso, etichetta, tono: "aida", ...extra };
  switch (e.type) {
    case "call.started":
      return mk(["operatore", "aida", "voice", "telefono"], "chiama");
    case "call.turn":
      return mk(["telefono", "voice"], undefined, { tono: "persona" });
    case "call.function": {
      const ag = daAgenti(e);
      const ok = p.ok !== false;
      return ok ? mk(ag.length >= 2 ? ag : ["voice", "aida"], FUNZIONE[String(p.name)] ?? String(p.name ?? "")) : mk(["voice", "guardian", "voice"], "bloccato", { bloccato: true });
    }
    case "call.ended":
      return mk(["voice", "aida", "memory"], "chiude la chiamata");
    case "appointment.completed":
      if (e.actorKind === "system") return mk(["gestionale", "scheduling", "aida"], "presente");
    // fallthrough
    case "appointment.confirmed":
    case "appointment.rescheduled":
    case "appointment.cancelled": {
      const inn = ingresso(p.via);
      const ag = daAgenti(e).filter((n) => n !== "aida" || !inn);
      const core = ag.includes("scheduling") ? ag : [...ag, "scheduling" as Nodo];
      return mk([...(inn ? [inn] : []), ...core, "gestionale"], e.type.endsWith("rescheduled") ? "sposta l'appuntamento" : e.type.endsWith("cancelled") ? "disdice" : e.type.endsWith("completed") ? "presente" : "conferma");
    }
    case "appointment.reminder":
      return p.canale === "sms" ? mk(["scheduling", "outreach", "sms"], "promemoria") : mk(["app", "navigator", "scheduling"], "promemoria");
    case "sms.sent":
      return mk([e.actorKind === "operator" ? "operatore" : "aida", "outreach", "sms"], "invia SMS");
    case "link.opened":
      return mk(["sms", "aida"], "link aperto", { tono: "persona" });
    case "barrier.recorded":
      return p.via === "link" ? mk(["sms", "aida", "insight"], "risponde dal link", { tono: "persona" }) : mk(["voice", "insight"], "registra il motivo");
    case "delegate.added":
      return mk(e.actorKind === "citizen" ? ["app", "navigator", "guardian", "navigator"] : ["voice", "guardian", "community"], "nuovo delegato");
    case "delegate.revoked":
    case "consent.revoked":
      return mk(["app", "navigator", "guardian"], "revoca");
    case "fact.extracted":
      return mk(["aida", "memory", "outreach"], "impara le preferenze");
    case "fact.approved":
    case "fact.rejected":
      return mk(["operatore", "memory"], e.type.endsWith("approved") ? "conferma un fatto" : "scarta un fatto", { tono: "persona" });
    case "support.requested": {
      const inn: Nodo | null = e.actorKind === "citizen" || e.actorKind === "delegate" ? "app" : null;
      const primo: Nodo = e.agents.includes("voice") ? "voice" : "navigator";
      return mk([...(inn ? [inn] : []), primo, "community", "associazione"], "chiede aiuto", { tono: "persona" });
    }
    case "support.updated":
      return mk(["associazione", "community", "app"], "risponde", { tono: "persona" });
    case "association.linked":
    case "association.unlinked":
      return mk(["app", "navigator", "community"], e.type.endsWith("unlinked") ? "scollega" : "collega");
    case "activity.joined":
      return mk(["app", "community", "associazione"], "partecipa", { tono: "persona" });
    case "assistant.message": {
      const ag = daAgenti(e).filter((n) => n !== "aida");
      return mk(["app", ...(ag.length ? ag : (["navigator"] as Nodo[]))], undefined, { tono: "persona" });
    }
    case "preferences.updated":
      return mk(["app", "navigator", "memory"], "aggiorna le preferenze");
    case "intervention.created":
      return mk(["aida", "operatore"], "serve una persona", { tono: "persona" });
    case "intervention.resolved":
      return e.actorKind === "association" ? mk(["associazione", "community", "aida"], "caso chiuso", { tono: "persona" }) : mk(["operatore", "aida"], "risolto", { tono: "persona" });
    case "guardian.clinical":
      return mk([e.agents.includes("navigator") ? "navigator" : "voice", "guardian", e.agents.includes("navigator") ? "navigator" : "voice"], p.kind === "emergency" ? "indica il 112" : "rimanda al medico", { bloccato: true });
    case "guardian.blocked":
      return mk(["aida", "guardian", "aida"], "bloccato", { bloccato: true });
    case "insight.proposals":
      return mk(["operatore", "insight", "operatore"], "propone una categoria");
    case "category.approved":
    case "category.rejected":
      return mk(["operatore", "insight"], "decide la categoria", { tono: "persona" });
    case "simulation.run":
      return mk(["operatore", "insight", "outreach"], "scenario 20 giorni");
    case "invitation.done_elsewhere":
      return mk(["voice", "scheduling", "gestionale"], "già fatto");
    case "outreach.call":
      return p.risponde ? mk(["aida", "outreach", "voice", "telefono", "voice"], "chiama", { tono: "persona" }) : mk(["aida", "outreach", "voice", "telefono"], "chiama");
    case "outreach.pharmacy":
      return mk(["aida", "outreach", "community"], "avvisa la farmacia");
    case "outreach.silence":
      return mk(["outreach", "memory"], "nessuna risposta");
    case "outreach.learned":
      return mk(["outreach", "memory"], "ricorda il canale");
    case "community.match":
      return mk(["aida", "community", "operatore"], "propone un volontario");
    case "intervention.assigned":
      return mk(["operatore", "community", "associazione"], "affida al volontario", { tono: "persona" });
    case "autopilot.status":
      return mk(["operatore", "aida"], "Aida al lavoro", { tono: "persona" });
    case "campaign.import":
      if (p.fonte === "gestionale") return mk(["gestionale", "aida", "outreach"], "nuovi inviti");
    // fallthrough
    case "campaign.created":
    case "campaign.status":
      return mk(["operatore", "aida", "outreach"], "campagna");
    default: {
      const ag = daAgenti(e);
      return ag.length >= 2 ? mk(ag) : null;
    }
  }
}

/** Frase breve per la sequenza: senza le note sui canali simulati, già dichiarate una volta in pagina. */
export const frasePulita = (s: string) => s.replace(/ · (telefonata )?simulat[ao][^·]*/gi, "").replace(/ · nessun invio reale/gi, "");

/** Copione dimostrativo per il sito (la telefonata di Maria). Dichiarato come simulazione dove viene mostrato. */
export const DEMO: { dopo: number; percorso: Nodo[]; etichetta?: string; tono?: "aida" | "persona"; bloccato?: boolean; stato?: "comunicazione" | "elaborazione" | "completamento" | "riposo"; frase: string; richiesta?: boolean }[] = [
  { dopo: 600, percorso: ["operatore", "aida", "voice", "telefono"], etichetta: "chiama", stato: "comunicazione", frase: "Aida chiama Maria, sul telefono di casa" },
  { dopo: 3200, percorso: ["telefono", "voice"], tono: "persona", stato: "comunicazione", frase: "«Sto bene, non ne ho bisogno»" },
  { dopo: 2200, percorso: ["voice", "insight"], etichetta: "registra il motivo", stato: "elaborazione", frase: "Il motivo viene registrato, senza dati clinici" },
  { dopo: 3000, percorso: ["telefono", "voice"], tono: "persona", stato: "comunicazione", frase: "«Il martedì lavoro fino alle 18»" },
  { dopo: 2000, percorso: ["voice", "scheduling"], etichetta: "cerca altre date", stato: "elaborazione", frase: "Scheduling cerca un sabato vicino a casa" },
  { dopo: 3000, percorso: ["voice", "scheduling", "gestionale"], etichetta: "sposta l'appuntamento", stato: "completamento", frase: "Appuntamento spostato; l'ente riceve l'avviso" },
  { dopo: 3200, percorso: ["voice", "guardian", "community"], etichetta: "nuovo delegato", stato: "elaborazione", frase: "Il Guardian verifica il consenso: Luca è delegato" },
  { dopo: 2600, percorso: ["aida", "outreach", "sms"], etichetta: "invia SMS", stato: "comunicazione", frase: "Luca riceve un messaggio" },
  { dopo: 3000, percorso: ["voice", "aida", "memory"], etichetta: "impara le preferenze", stato: "elaborazione", frase: "Memory ricorda: meglio dopo le 18" },
  { dopo: 2600, percorso: ["aida", "operatore"], etichetta: "serve una persona", tono: "persona", stato: "riposo", frase: "Un operatore conferma il delegato", richiesta: true },
];
