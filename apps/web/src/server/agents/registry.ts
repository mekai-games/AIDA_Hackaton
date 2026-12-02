/** Catalogo dei moduli agentici di Aida Intelligence (un unico backend orchestrato). */
export type AgentKey = "orchestrator" | "outreach" | "voice" | "scheduling" | "memory" | "navigator" | "community" | "insight" | "guardian";

export interface AgentDef {
  key: AgentKey;
  name: string;
  role: string;
  description: string;
  functions: string[];
  consumes: string[];
  produces: string[];
  limits: string[];
  usesLanguageModel: boolean;
}

export const AGENTS: AgentDef[] = [
  {
    key: "orchestrator",
    name: "Aida Orchestrator",
    role: "Coordinamento",
    description: "Riceve gli eventi da canali, app e gestionale, assegna i compiti ai moduli e mantiene lo stato dei flussi.",
    functions: ["instrada_evento", "apri_flusso", "chiudi_flusso", "richiedi_intervento_umano"],
    consumes: ["*"],
    produces: ["agent.task", "intervention.created"],
    limits: ["Non prende decisioni cliniche", "Ogni passaggio è registrato"],
    usesLanguageModel: false,
  },
  {
    key: "outreach",
    name: "Outreach Agent",
    role: "Prossimo contatto",
    description: "Sceglie canale, fascia oraria e strategia di contatto con regole statistiche spiegabili (punteggio per canale, K = 3).",
    functions: ["calcola_prossimo_contatto", "spiega_scelta", "avanza_cascata", "passa_a_operatore"],
    consumes: ["invitation.sent", "call.ended", "sms.sent", "fact.applied"],
    produces: ["outreach.planned"],
    limits: ["Rispetta rifiuti e preferenze", "Massimo 1 contatto al giorno", "Nessun dato clinico nel calcolo"],
    usesLanguageModel: false,
  },
  {
    key: "voice",
    name: "Voice Agent",
    role: "Conversazioni telefoniche",
    description: "Gestisce le telefonate in uscita, anche verso telefoni fissi. Si presenta come assistente automatico e usa solo informazioni da fonti ufficiali.",
    functions: ["conferma_appuntamento", "trova_date", "sposta_appuntamento", "registra_barriera", "aggiungi_delegato", "segna_gia_fatto", "richiedi_operatore"],
    consumes: ["call.requested"],
    produces: ["call.started", "call.turn", "call.function", "call.ended"],
    limits: ["Nessuna diagnosi o valutazione personale", "Domande cliniche → medico, emergenze → 112", "Non insiste più di una volta"],
    usesLanguageModel: true,
  },
  {
    key: "scheduling",
    name: "Scheduling Agent",
    role: "Appuntamenti",
    description: "Cerca disponibilità nella struttura appropriata più vicina, conferma, sposta, disdice e programma i promemoria.",
    functions: ["cerca_disponibilita", "conferma", "sposta", "disdici", "promemoria"],
    consumes: ["appointment.*"],
    produces: ["appointment.confirmed", "appointment.rescheduled", "appointment.cancelled"],
    limits: ["Non decide quali esami siano clinicamente necessari", "Solo posti realmente liberi"],
    usesLanguageModel: false,
  },
  {
    key: "memory",
    name: "Memory Agent",
    role: "Fatti non clinici",
    description: "Estrae dalle conversazioni solo fatti organizzativi consentiti (fasce orarie, canale, esigenze di comunicazione, delegati) con la frase di origine.",
    functions: ["estrai_fatti", "applica_fatto", "proponi_conferma"],
    consumes: ["call.ended"],
    produces: ["fact.extracted", "fact.applied"],
    limits: ["Mai sintomi, malattie o farmaci", "Delegati, recapiti e lingua richiedono approvazione umana"],
    usesLanguageModel: true,
  },
  {
    key: "navigator",
    name: "Care Navigator",
    role: "Accompagnamento",
    description: "Aiuta la persona a capire e organizzare il percorso già definito dai professionisti: prossimo appuntamento, luogo, documenti amministrativi, contatti.",
    functions: ["prossimo_appuntamento", "indicazioni", "documenti_da_portare", "contatti_struttura", "proponi_spostamento"],
    consumes: ["assistant.message"],
    produces: ["assistant.reply", "action.pending"],
    limits: ["Non modifica percorsi clinici", "Non interpreta referti", "Ogni modifica richiede conferma esplicita"],
    usesLanguageModel: true,
  },
  {
    key: "community",
    name: "Community Agent",
    role: "Rete di supporto",
    description: "Collega la persona alla propria associazione: inoltra richieste di supporto, trova attività pubblicate, facilita il contatto con un referente.",
    functions: ["inoltra_richiesta", "trova_attivita", "contatta_referente"],
    consumes: ["support.requested", "association.linked"],
    produces: ["support.forwarded"],
    limits: ["Condivide solo gli ambiti autorizzati", "Nessuna rete sociale pubblica"],
    usesLanguageModel: false,
  },
  {
    key: "insight",
    name: "Insight Agent",
    role: "Analisi aggregate",
    description: "Analizza dati aggregati su campagne, barriere ed efficacia dei contatti; propone nuove categorie organizzative da approvare.",
    functions: ["statistiche_campagna", "raggruppa_barriere", "proponi_categoria", "simula_20_giorni"],
    consumes: ["barrier.recorded"],
    produces: ["insight.proposals"],
    limits: ["Nessun punteggio di rischio sanitario individuale", "Le categorie si applicano solo dopo approvazione"],
    usesLanguageModel: true,
  },
  {
    key: "guardian",
    name: "Guardian",
    role: "Sicurezza trasversale",
    description: "Controlli deterministici lato server: autorizzazioni, consensi e deleghe, limiti di frequenza, numeri ammessi, richieste cliniche non consentite, integrità.",
    functions: ["verifica_ruolo", "verifica_consenso", "verifica_frequenza", "verifica_numero", "filtra_richiesta_clinica", "registra_blocco"],
    consumes: ["*"],
    produces: ["guardian.blocked", "guardian.passed"],
    limits: ["Regole scritte nel codice, non affidate al modello linguistico"],
    usesLanguageModel: false,
  },
];

export const AGENT_BY_KEY = Object.fromEntries(AGENTS.map((a) => [a.key, a])) as Record<AgentKey, AgentDef>;
