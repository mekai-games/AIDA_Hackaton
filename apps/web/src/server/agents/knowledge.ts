/**
 * Base di conoscenza chiusa (documento di progetto, sez. 13.2).
 * Informazioni GENERALI, mai valutazioni personali. Stato: BOZZA da verificare riga per riga sulle pagine
 * ufficiali (Ministero della Salute, Osservatorio Nazionale Screening, ISS/EpiCentro) prima di un uso reale.
 */
export interface KbEntry {
  id: string;
  question: string;
  answer: string;
  source: string;
  keywords: RegExp;
}

export const KNOWLEDGE: KbEntry[] = [
  { id: "perche", question: "Perché devo farla se sto bene?", answer: "Lo screening serve proprio a chi sta bene e non ha disturbi: cerca di trovare un problema quando è molto piccolo, prima che dia segni, quando le cure sono più semplici ed efficaci.", source: "Ministero della Salute, Osservatorio Nazionale Screening", keywords: /(sto bene|non ne ho bisogno|non mi serve|perch[eé] (devo|dovrei)|a cosa serve)/i },
  { id: "costo", question: "Quanto costa? Serve la ricetta?", answer: "È gratuito e non serve la ricetta del medico: basta l'invito.", source: "Ministero della Salute", keywords: /(costa|pagare|gratis|gratuit|ricetta|ticket)/i },
  { id: "freq_mammo", question: "Ogni quanto si fa la mammografia?", answer: "Nel programma, ogni due anni per le donne dai 50 ai 69 anni. Alcune regioni allargano la fascia d'età.", source: "Ministero della Salute, Osservatorio Nazionale Screening", keywords: /(ogni quanto).*(mammograf)|(mammograf).*(ogni quanto)/i },
  { id: "freq_cerv", question: "Ogni quanto lo screening cervicale?", answer: "Pap test ogni tre anni dai 25 ai 29 anni; test HPV ogni cinque anni dai 30 ai 64 anni.", source: "Ministero della Salute, Osservatorio Nazionale Screening", keywords: /(ogni quanto).*(pap|hpv|cervical)|(pap|hpv|cervical).*(ogni quanto)/i },
  { id: "dolore", question: "La mammografia fa male?", answer: "Il seno viene compresso per pochi secondi: può essere fastidioso, ma dura poco. L'esame dura pochi minuti.", source: "Osservatorio Nazionale Screening, ISS", keywords: /(fa male|doloros|fastidi)/i },
  { id: "radiazioni", question: "E le radiazioni?", answer: "La dose è molto bassa. Nella fascia d'età del programma i benefici sono superiori ai rischi.", source: "ISS, Osservatorio Nazionale Screening", keywords: /(radiazion|raggi)/i },
  { id: "portare", question: "Cosa devo portare?", answer: "La tessera sanitaria, la lettera se ce l'ha, e gli esami precedenti se li ha.", source: "Lettere di invito delle ASL", keywords: /(cosa (devo )?portare|documenti|tessera)/i },
  { id: "chi_legge", question: "Chi legge l'esame?", answer: "Nei programmi di screening la mammografia viene letta da due radiologi, separatamente.", source: "Osservatorio Nazionale Screening", keywords: /(chi (la )?legge|radiolog)/i },
  { id: "risultato", question: "Come ricevo il risultato?", answer: "Se è tutto nella norma, di solito arriva per lettera. Se serve un approfondimento, il centro la contatta.", source: "Osservatorio Nazionale Screening, lettere ASL", keywords: /(risultat|esito|come (lo )?so)/i },
  { id: "richiamo", question: "Se mi richiamano vuol dire che ho un tumore?", answer: "No. Nella maggior parte dei casi l'approfondimento esclude un tumore.", source: "Osservatorio Nazionale Screening", keywords: /(richiam|approfondiment)/i },
  { id: "accompagnare", question: "Posso farmi accompagnare?", answer: "Sì, può venire con qualcuno. Se non ha chi la accompagna, l'associazione può aiutarla.", source: "Lettere di invito delle ASL", keywords: /(accompagn|venire con)/i },
  { id: "preparazione", question: "Come mi preparo al Pap test o al test HPV?", answer: "Di solito si consiglia di evitare rapporti, lavande e creme vaginali nei due giorni prima, e di non farlo durante il ciclo.", source: "Osservatorio Nazionale Screening, lettere ASL", keywords: /(prepar)/i },
];

export function kbPrompt(): string {
  return KNOWLEDGE.map((k, i) => `${i + 1}. D: ${k.question}\n   R: ${k.answer}\n   Fonte: ${k.source}`).join("\n");
}

export function kbMatch(text: string): KbEntry | null {
  return KNOWLEDGE.find((k) => k.keywords.test(text)) ?? null;
}
