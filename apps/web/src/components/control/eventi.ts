/** Tipi e etichette degli eventi di prevenzione nel Control Center (forma: contratto PreventionEvent). */
export interface EventoCC {
  id: string;
  title: string;
  description: string;
  audience: string | null;
  topic: string;
  topicLabel: string;
  kind: string;
  kindLabel: string;
  participation: "posto" | "iscrizione" | "libero";
  status: "draft" | "published" | "cancelled";
  startsAt: string;
  endsAt: string;
  dateLabel: string;
  organizer: { id: string; name: string; kind: "asl" | "association" | "platform"; associationId: string | null };
  campaignId: string | null;
  place: { name: string; address: string | null; lat: number | null; lng: number | null; siteId: string | null; onlineUrl: string | null };
  availability: { available: boolean; freeSlots: number | null; registered: number | null; capacity: number | null; label: string };
}
export interface Sede { id: string; name: string; address: string; lat: number | null; lng: number | null }
export interface ElencoEventi { items: EventoCC[]; topics: { key: string; label: string; count: number }[]; sites?: Sede[]; myOrganizationId?: string | null }

export const TEMI: [string, string][] = [
  ["mammografia", "Mammografia"],
  ["cervicale", "Pap test e HPV test"],
  ["colon", "Colon-retto"],
  ["vaccinazioni", "Vaccinazioni"],
  ["cuore", "Cuore e pressione"],
  ["diabete", "Diabete"],
  ["pelle", "Pelle e nei"],
  ["vista_udito", "Vista e udito"],
  ["bocca", "Salute della bocca"],
  ["salute_mentale", "Benessere psicologico"],
  ["stili_di_vita", "Stili di vita"],
  ["generale", "Prevenzione in generale"],
  ["altro", "Altro"],
];
export const TIPI: [string, string][] = [
  ["esame", "Esame"],
  ["vaccinazione", "Vaccinazione"],
  ["informativa", "Incontro informativo"],
  ["incontro", "Incontro"],
  ["laboratorio", "Laboratorio"],
  ["attivita_fisica", "Attività fisica"],
  ["online", "Online"],
  ["accompagnamento", "Accompagnamento"],
  ["sportello", "Sportello"],
  ["altro", "Altro"],
];
export const STATO_EVENTO: Record<string, { parola: string; punto: string }> = {
  draft: { parola: "Bozza", punto: "border-[1.5px] border-line-strong" },
  published: { parola: "Pubblicato", punto: "bg-accent" },
  cancelled: { parola: "Annullato", punto: "bg-line-strong" },
};

/** Raggruppa gli eventi per luogo (coordinate arrotondate): un segnaposto per luogo, come nell'app. */
export function perLuogo(items: EventoCC[]) {
  const map = new Map<string, { lat: number; lng: number; name: string; items: EventoCC[] }>();
  for (const e of items) {
    if (e.place.lat == null || e.place.lng == null) continue;
    const k = `${e.place.lat.toFixed(4)},${e.place.lng.toFixed(4)}`;
    const g = map.get(k) ?? { lat: e.place.lat, lng: e.place.lng, name: e.place.name, items: [] };
    g.items.push(e);
    map.set(k, g);
  }
  return [...map.values()];
}
