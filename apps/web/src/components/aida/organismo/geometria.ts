/** Geometria dell'organismo (docs/redesign/06-aida-dal-vivo.md). Coordinate su una tela 1200 × 640. */
export const W = 1200;
export const H = 640;
export const MEMBRANA = { x: 262, y: 56, w: 676, h: 528, r: 210 };

export type Nodo =
  | "aida" | "voice" | "outreach" | "navigator" | "scheduling" | "community" | "memory" | "insight"
  | "telefono" | "sms" | "app" | "operatore" | "associazione" | "gestionale" | "guardian";

export type TipoNodo = "centro" | "modulo" | "canale" | "persona" | "sistema" | "membrana";

export const NODI: Record<Nodo, { x: number; y: number; tipo: TipoNodo; nome: string; fa?: string; nonFa?: string }> = {
  aida: { x: 600, y: 320, tipo: "centro", nome: "Aida", fa: "Riceve ogni evento, assegna i compiti ai moduli e tiene il filo di ogni flusso.", nonFa: "Non prende decisioni cliniche." },
  voice: { x: 400, y: 188, tipo: "modulo", nome: "Voice", fa: "Parla al telefono, anche sul fisso, e si presenta come assistente automatico.", nonFa: "Non valuta sintomi e non insiste più di una volta." },
  outreach: { x: 400, y: 320, tipo: "modulo", nome: "Outreach", fa: "Sceglie canale e orario del prossimo contatto con regole spiegabili.", nonFa: "Non usa dati clinici e rispetta i rifiuti." },
  navigator: { x: 400, y: 452, tipo: "modulo", nome: "Care Navigator", fa: "Aiuta la persona nell'app: appuntamento, luogo, cosa portare.", nonFa: "Non interpreta referti; ogni modifica chiede conferma." },
  scheduling: { x: 800, y: 452, tipo: "modulo", nome: "Scheduling", fa: "Trova posti liberi vicino a casa, conferma, sposta, disdice.", nonFa: "Non decide quali esami servono." },
  community: { x: 800, y: 320, tipo: "modulo", nome: "Community", fa: "Collega la persona alla sua associazione e inoltra le richieste di aiuto.", nonFa: "Condivide solo ciò che la persona ha autorizzato." },
  memory: { x: 600, y: 500, tipo: "modulo", nome: "Memory", fa: "Ricorda le preferenze organizzative, con la frase da cui vengono.", nonFa: "Non registra mai sintomi, malattie o farmaci." },
  insight: { x: 800, y: 188, tipo: "modulo", nome: "Insight", fa: "Legge i dati aggregati e propone nuove categorie di barriera.", nonFa: "Non calcola rischi sanitari individuali." },
  telefono: { x: 118, y: 188, tipo: "canale", nome: "Telefono" },
  sms: { x: 118, y: 320, tipo: "canale", nome: "SMS e link" },
  app: { x: 118, y: 452, tipo: "canale", nome: "App" },
  operatore: { x: 1082, y: 188, tipo: "persona", nome: "Operatore" },
  associazione: { x: 1082, y: 320, tipo: "persona", nome: "Associazione" },
  gestionale: { x: 1082, y: 452, tipo: "sistema", nome: "Gestionale dell'ente" },
  guardian: { x: 600, y: 56, tipo: "membrana", nome: "Guardian", fa: "Verifica ogni passaggio con regole scritte nel codice: autorizzazioni, consensi, limiti, richieste cliniche.", nonFa: "Non dipende dal modello linguistico." },
};

export const MODULI: Nodo[] = ["voice", "outreach", "navigator", "scheduling", "community", "memory", "insight"];
export const MONDO_SX: Nodo[] = ["telefono", "sms", "app"];
export const MONDO_DX: Nodo[] = ["operatore", "associazione", "gestionale"];
/** Disposizione speculare: tre moduli per lato, ciascuno sulla riga del suo collegamento esterno; Memory sotto Aida. */
export const ZONE = [
  { nome: "contatto", x: 400, y: 120 },
  { nome: "organizzazione", x: 800, y: 120 },
  { nome: "apprendimento", x: 600, y: 576 },
];
/** Trama tenue sempre visibile: chi collabora con chi. */
export const TRAMA: [Nodo, Nodo][] = [["aida", "voice"], ["aida", "outreach"], ["aida", "navigator"], ["aida", "scheduling"], ["aida", "community"], ["aida", "memory"], ["aida", "insight"], ["voice", "outreach"], ["outreach", "navigator"], ["insight", "community"], ["community", "scheduling"]];

const esterno = (n: Nodo) => NODI[n].tipo === "canale" || NODI[n].tipo === "persona" || NODI[n].tipo === "sistema";

/** Tracciato morbido tra due nodi: dritto da e verso Aida e il mondo, leggermente curvo tra moduli. */
export function tratto(a: Nodo, b: Nodo): string {
  const A = NODI[a];
  const B = NODI[b];
  if (a === "aida" || b === "aida" || esterno(a) || esterno(b) || a === "guardian" || b === "guardian") return `M${A.x},${A.y} L${B.x},${B.y}`;
  const mx = (A.x + B.x) / 2;
  const my = (A.y + B.y) / 2;
  const cx = mx + (NODI.aida.x - mx) * 0.32;
  const cy = my + (NODI.aida.y - my) * 0.32;
  return `M${A.x},${A.y} Q${cx},${cy} ${B.x},${B.y}`;
}

/** Punto in cui un tratto attraversa la membrana (se collega il mondo esterno a un modulo). */
export function attraversamento(a: Nodo, b: Nodo): { x: number; y: number } | null {
  if (a === "guardian" || b === "guardian") return { x: NODI.guardian.x, y: NODI.guardian.y };
  if (esterno(a) === esterno(b)) return null;
  const out = esterno(a) ? NODI[a] : NODI[b];
  const inn = esterno(a) ? NODI[b] : NODI[a];
  const bx = out.x < W / 2 ? MEMBRANA.x : MEMBRANA.x + MEMBRANA.w;
  const t = (bx - out.x) / (inn.x - out.x);
  return { x: bx, y: out.y + (inn.y - out.y) * t };
}

export const persona = (n: Nodo) => ["telefono", "sms", "app", "operatore", "associazione"].includes(n);

export interface Flusso {
  id: string;
  percorso: Nodo[];
  etichetta?: string;
  /** corallo quando c'entra una persona, menta quando agisce Aida */
  tono: "aida" | "persona";
  bloccato?: boolean;
  sessione?: string | null;
  origine?: "real" | "simulated" | "synthetic" | "demo";
  testo?: string;
  ora?: string;
}
