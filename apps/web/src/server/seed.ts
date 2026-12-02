import "server-only";
import { AGENTS } from "./agents/registry";
import { hashPassword } from "./auth";
import { type Q, withSystemDuringInit } from "./db";
import { addDays, linkCode, prng, romeDate, romeParts, romeWeekday, startOfRomeDay } from "./util";
import { seedAssociationCampaigns } from "./services/campagneAssociazioni";

/**
 * Dati sintetici dimostrativi. Nessun dato reale: nomi inventati, numeri chiaramente finti (+39 000 …),
 * ente "ASL Demo" e associazione "Rete Salute Demo" fittizi. Generazione deterministica (seme fisso).
 */
export const DEMO_PASSWORD = "aida-demo-2026";
export const DEMO_ACCOUNTS = [
  { key: "operatore", role: "institutional_operator", name: "Chiara Bassi", label: "Operatrice · Centro Screening ASL Demo" },
  { key: "associazione", role: "association_operator", name: "Paola Ferri", label: "Referente · Rete Salute Demo" },
  { key: "admin", role: "administrator", name: "Amministrazione Aida", label: "Amministratore tecnico" },
  { key: "giulia", role: "citizen", name: "Giulia Conti", label: "Cittadina · app Aida Personal" },
  { key: "luca", role: "citizen", name: "Luca Rossi", label: "Cittadino · figlio di Maria (delegato dopo la chiamata)" },
] as const;

/** Eventi per (sede, programma) con i posti di screening: stessa regola della migrazione 0006. */
const SITE_EVENTS_SQL = `
with g as (
  select sl.site_id, sl.program, min(sl.starts_at) as first_at, max(sl.starts_at + make_interval(mins => sl.duration_min)) as last_at
  from slots sl where sl.program in ('mammografia', 'cervicale') and sl.event_id is null
  group by sl.site_id, sl.program
)
insert into prevention_events (organization_id, campaign_id, topic, kind, title, description, audience, participation, starts_at, ends_at, site_id, place_name, address, lat, lng, status)
select s.organization_id,
       (select c.id from prevention_campaigns c where c.organization_id = s.organization_id and c.program = g.program and c.status = 'active' order by c.starts_on desc limit 1),
       g.program, 'esame',
       case when g.program = 'mammografia' then (case when s.saturday = 'solo_sabato' then 'Mammografia il sabato · ' else 'Mammografia · ' end) || s.name
            else 'Pap test e HPV test · ' || s.name end,
       case when g.program = 'mammografia' then 'Mammografia di screening gratuita del programma regionale. Scegli giorno e orario tra i posti liberi.'
            else 'Pap test o HPV test di screening gratuito del programma regionale. Scegli giorno e orario tra i posti liberi.' end,
       case when g.program = 'mammografia' then 'Donne tra 50 e 69 anni, come previsto dal programma di screening'
            else 'Donne tra 25 e 64 anni, come previsto dal programma di screening' end,
       'posto', g.first_at, g.last_at, s.id, s.name, s.address, s.lat, s.lng,
       case when s.lat is not null and s.lng is not null then 'published' else 'draft' end
from g join sites s on s.id = g.site_id;
update slots sl set event_id = e.id from prevention_events e
where e.site_id = sl.site_id and e.topic = sl.program and e.participation = 'posto' and sl.event_id is null;`;

export const DISTRICTS = ["Centro", "Periferia Est", "Colline", "Litorale"] as const;

/** Identificativi stabili: le sessioni (web e app) restano valide anche dopo il ripristino della demo. */
export const FIXED = {
  asl: "a1da0000-0000-4000-8000-000000000001",
  assocOrg: "a1da0000-0000-4000-8000-000000000002",
  platform: "a1da0000-0000-4000-8000-000000000003",
  association: "a1da0000-0000-4000-8000-000000000010",
  maria: "a1da0000-0000-4000-8000-0000000000a1",
  giulia: "a1da0000-0000-4000-8000-0000000000a2",
  luca: "a1da0000-0000-4000-8000-0000000000a3",
  users: { operatore: "a1da0000-0000-4000-8000-000000000101", associazione: "a1da0000-0000-4000-8000-000000000102", admin: "a1da0000-0000-4000-8000-000000000103", giulia: "a1da0000-0000-4000-8000-000000000104", luca: "a1da0000-0000-4000-8000-000000000105" } as Record<string, string>,
};

export const F_NAMES = ["Anna", "Lucia", "Rosa", "Paola", "Franca", "Carla", "Elena", "Teresa", "Silvia", "Laura", "Marta", "Sara", "Chiara", "Daniela", "Patrizia", "Roberta", "Antonella", "Cristina", "Grazia", "Rita", "Giovanna", "Barbara", "Monica", "Simona", "Federica", "Valeria", "Alessandra", "Francesca", "Emanuela", "Ilaria", "Nadia", "Loredana", "Sabrina", "Gabriella", "Angela", "Caterina", "Luisa", "Tiziana", "Marina", "Beatrice"];
export const SURNAMES = ["Bianchi", "Romano", "Colombo", "Ricci", "Marino", "Greco", "Bruno", "Gallo", "Costa", "Fontana", "Caruso", "Mancini", "Lombardi", "Moretti", "Barbieri", "Ferrara", "Santoro", "Rinaldi", "Leone", "Longo", "Gentile", "Martini", "Serra", "Vitale", "Marchetti", "Cattaneo", "Pellegrini", "Palumbo", "Sanna", "Fabbri", "De Luca", "Messina", "Silvestri", "Parisi", "Villa", "Ferri", "Grasso", "Bellini", "Basile", "Riva"];
const FOREIGN = [
  { first: "Ioana", last: "Popescu", lang: "ro" },
  { first: "Fatima", last: "El Amrani", lang: "ar" },
  { first: "Lucía", last: "Gómez", lang: "es" },
  { first: "Mei", last: "Chen", lang: "zh" },
  { first: "Olena", last: "Kovalenko", lang: "uk" },
  { first: "Amina", last: "Diallo", lang: "fr" },
  { first: "Grace", last: "Okafor", lang: "en" },
  { first: "Elena", last: "Ionescu", lang: "ro" },
  { first: "Nadia", last: "Benali", lang: "ar" },
  { first: "Svitlana", last: "Bondarenko", lang: "uk" },
  { first: "Rosa", last: "Quispe", lang: "es" },
  { first: "Li", last: "Wang", lang: "zh" },
];
export const GP = ["dott.ssa Bellucci", "dott. Ferraro", "dott.ssa Neri", "dott. Galli", "dott.ssa Orlando", "dott. Testa"];
export const PHARMACIES = ["Farmacia Centrale Demo", "Farmacia del Borgo Demo", "Farmacia Est Demo", "Farmacia delle Colline Demo", "Farmacia del Porto Demo"];

const ACCOMPANIMENT_PHRASES = [
  "Mio marito non guida più e da sola non ci arrivo.",
  "Da sola non me la sento di andare.",
  "Non ho nessuno che mi porti fino all'ospedale.",
  "I miei figli lavorano fuori, non ho chi mi accompagna.",
  "Senza macchina è un problema, l'autobus da qui non passa.",
  "Vorrei andarci ma ho bisogno che qualcuno venga con me.",
  "Mia figlia abita lontano, non ho un passaggio.",
  "Ci andrei se qualcuno mi accompagnasse.",
  "Sono sola in casa, non so come arrivarci.",
  "Mio fratello mi portava, ora non può più.",
  "Non me la sento di prendere due autobus da sola.",
  "Servirebbe qualcuno che mi dia un passaggio.",
];
const OTHER_PHRASES = ["Ho cambiato casa e la lettera è arrivata al vecchio indirizzo.", "Non ho capito bene cosa devo fare.", "Mi hanno detto che è inutile."];

type Rng = ReturnType<typeof prng>;

async function insertMany(q: Q, table: string, cols: string[], rows: unknown[][], returning?: string) {
  const out: Record<string, unknown>[] = [];
  const chunk = 150;
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part
      .map((r) => {
        const ph = r.map((v) => {
          params.push(v);
          return `$${params.length}`;
        });
        return `(${ph.join(",")})`;
      })
      .join(",");
    const res = await q.all(`insert into ${table} (${cols.join(",")}) values ${values}${returning ? ` returning ${returning}` : ""}`, params);
    out.push(...res);
  }
  return out;
}

const fakePhone = (r: Rng, mobile: boolean) => `+39 000 ${mobile ? "3" : "0"}${r.int(10, 99)} ${r.int(1000, 9999)}`;

export async function seedDemo() {
  await withSystemDuringInit(async (q) => {
    // Più servizi possono avviarsi insieme sullo stesso database: uno solo popola, gli altri trovano i dati.
    await q.all("select pg_advisory_xact_lock($1)", [7410_2027]);
    const existing = await q.one<{ n: number }>("select count(*)::int as n from public.citizens");
    if ((existing?.n ?? 0) > 0) return;
    const r = prng(20261202);
    const now = new Date();
    const today = startOfRomeDay(now);
    const at = (dayOffset: number, hh: number, mm = 0) => {
      const p = romeParts(addDays(today, dayOffset));
      return romeDate(p.y, p.m, p.d, hh, mm);
    };

    // ───────── Enti ─────────
    const [asl, assocOrg, platform] = (await insertMany(
      q,
      "organizations",
      ["id", "kind", "name", "short_name", "description", "phone", "email", "address", "hours"],
      [
        [FIXED.asl, "asl", "ASL Demo · Centro Screening", "ASL Demo", "Azienda sanitaria immaginaria usata per la dimostrazione. Nessun riferimento a enti reali.", "+39 000 000 0001", "screening@asl.demo", "Via Roma 1, Distretto Centro", "Lun–Ven 8:00–18:00"],
        [FIXED.assocOrg, "association", "Rete Salute Demo", "Rete Salute", "Associazione fittizia di volontariato per l'accompagnamento alla prevenzione.", "+39 000 000 0101", "contatti@retesalute.demo", "Via dei Tigli 12, Distretto Centro", "Lun–Ven 9:00–13:00 · Mar e Gio 15:00–18:00"],
        [FIXED.platform, "platform", "Aida", "Aida", "Piattaforma dimostrativa.", null, null, null, null],
      ],
      "id",
    )) as { id: string }[];

    const [assoc] = (await insertMany(
      q,
      "associations",
      ["id", "organization_id", "name", "description", "referent_name", "referent_role", "phone", "email", "address", "hours", "services"],
      [
        [
          FIXED.association,
          assocOrg.id,
          "Rete Salute Demo",
          "Volontarie e volontari che aiutano le persone a raggiungere gli appuntamenti di prevenzione: accompagnamento, aiuto con le prenotazioni, incontri informativi con materiali delle fonti ufficiali.",
          "Paola Ferri",
          "Referente volontari",
          "+39 000 000 0101",
          "contatti@retesalute.demo",
          "Via dei Tigli 12, Distretto Centro",
          "Lun–Ven 9:00–13:00 · Mar e Gio 15:00–18:00",
          JSON.stringify([
            { key: "accompagnamento", title: "Accompagnamento agli appuntamenti", description: "Un volontario ti accompagna da casa alla struttura e ritorno." },
            { key: "prenotazioni", title: "Aiuto con prenotazioni e spostamenti", description: "Ti aiutiamo a gestire date e promemoria." },
            { key: "sportello", title: "Sportello informativo", description: "Informazioni generali sui programmi di prevenzione, da fonti ufficiali." },
            { key: "incontri", title: "Incontri informativi", description: "Momenti di gruppo con materiali del Ministero della Salute e dell'ISS." },
          ]),
        ],
      ],
      "id",
    )) as { id: string }[];

    await insertMany(
      q,
      "association_posts",
      ["association_id", "title", "body", "published_at"],
      [
        [assoc.id, "Nuovi turni di accompagnamento il sabato", "Da questo mese i volontari accompagnano anche il sabato mattina all'unità mobile delle Colline. Basta una richiesta dall'app o una telefonata.", addDays(now, -2).toISOString()],
        [assoc.id, "Sportello aperto anche il giovedì pomeriggio", "Lo sportello di Via dei Tigli è aperto il giovedì dalle 15 alle 18.", addDays(now, -6).toISOString()],
      ],
    );

    // ───────── Sedi e posti ─────────
    const sites = (await insertMany(
      q,
      "sites",
      ["organization_id", "name", "address", "district", "saturday", "phone", "hours", "lat", "lng"],
      [
        [asl.id, "Ospedale Centrale", "Via Roma 1, Distretto Centro", "Centro", "no", "+39 000 000 0011", "Lun–Ven 8:00–18:00", 41.9028, 12.4964],
        [asl.id, "Casa della Comunità Est", "Viale dei Pini 40, Periferia Est", "Periferia Est", "mattina", "+39 000 000 0012", "Lun–Ven 8:30–17:30 · Sab 8:30–12:30", 41.8986, 12.5482],
        [asl.id, "Unità mobile Colline", "Piazza del Mercato, Colline", "Colline", "solo_sabato", "+39 000 000 0013", "Solo sabato 8:30–12:30", 41.8125, 12.6744],
      ],
      "id, name, district",
    )) as { id: string; name: string; district: string }[];
    const [hosp, cdc, mobile] = sites;
    const travel: Record<string, number[]> = { Centro: [10, 25, 40], "Periferia Est": [25, 10, 35], Colline: [45, 35, 12], Litorale: [30, 40, 45] };
    await insertMany(
      q,
      "travel_times",
      ["district", "site_id", "minutes"],
      Object.entries(travel).flatMap(([d, mins]) => mins.map((m, i) => [d, sites[i].id, m])),
    );

    type SlotRow = { id: string; site_id: string; program: string; starts_at: string };
    const slotRows: unknown[][] = [];
    for (let off = -30; off <= 35; off++) {
      const day = addDays(today, off);
      const wd = romeWeekday(day);
      const p = romeParts(day);
      const add = (siteId: string, program: string, hh: number, mm: number) => slotRows.push([siteId, program, romeDate(p.y, p.m, p.d, hh, mm).toISOString(), program === "mammografia" ? 20 : 15]);
      if (wd >= 1 && wd <= 5) {
        for (let h = 9; h <= 12; h++) for (const m of [0, 30]) add(hosp.id, "mammografia", h, m);
        for (let h = 14; h <= 17; h++) for (const m of [0, 30]) add(hosp.id, "cervicale", h, m);
        add(hosp.id, "cervicale", 18, 0);
        for (let h = 9; h <= 12; h++) for (const m of [0, 30]) add(cdc.id, "mammografia", h, m);
        for (let h = 15; h <= 17; h++) for (const m of [0, 30]) add(cdc.id, "cervicale", h, m);
      }
      if (wd === 6) {
        for (const [h, m] of [[9, 0], [9, 30], [10, 0], [10, 30]]) add(cdc.id, "mammografia", h, m);
        for (const [h, m] of [[11, 0], [11, 30]]) add(cdc.id, "cervicale", h, m);
        for (const [h, m] of [[8, 30], [9, 0], [9, 30], [10, 0], [10, 30], [11, 0], [11, 30], [12, 0]]) add(mobile.id, "mammografia", h, m);
      }
    }
    const slots = (await insertMany(q, "slots", ["site_id", "program", "starts_at", "duration_min"], slotRows, "id, site_id, program, starts_at")) as SlotRow[];
    const taken = new Set<string>();

    // Riserve per la demo: il martedì di Maria, il sabato successivo all'unità mobile, la data di Giulia.
    let mariaDay = 8;
    while (romeWeekday(addDays(today, mariaDay)) !== 2) mariaDay++;
    let satAfter = mariaDay + 1;
    while (romeWeekday(addDays(today, satAfter)) !== 6) satAfter++;
    let giuliaDay = 8;
    while (![1, 2, 3, 4].includes(romeWeekday(addDays(today, giuliaDay))) || giuliaDay === mariaDay) giuliaDay++;
    const findSlot = (siteId: string, program: string, d: Date) => slots.find((s) => s.site_id === siteId && s.program === program && new Date(s.starts_at).getTime() === d.getTime());
    const mariaSlot = findSlot(hosp.id, "mammografia", at(mariaDay, 10, 0))!;
    const reserved = new Set<string>([
      mariaSlot.id,
      ...[at(satAfter, 9, 30), at(satAfter, 10, 0), at(satAfter, 9, 0)].map((d) => findSlot(mobile.id, "mammografia", d)?.id).filter(Boolean) as string[],
    ]);
    const giuliaSlot = findSlot(hosp.id, "cervicale", at(giuliaDay, 17, 30))!;
    reserved.add(giuliaSlot.id);
    // Lasciamo liberi anche alcuni posti serali e del sabato per le alternative proposte alle persone.
    for (const s of slots) {
      const p = romeParts(new Date(s.starts_at));
      if (p.hh >= 17 && r.chance(0.5)) reserved.add(s.id);
      if (romeWeekday(new Date(s.starts_at)) === 6 && r.chance(0.35)) reserved.add(s.id);
    }

    // ───────── Categorie di barriera (doc 9) — "accompagnamento" volutamente assente ─────────
    await insertMany(
      q,
      "barrier_categories",
      ["key", "name", "description"],
      [
        ["non_ricevuto", "Non ricevuto", "Non ha ricevuto o visto l'invito"],
        ["non_serve", "Non ne ho bisogno", "Ritiene di non averne bisogno perché sta bene"],
        ["orario", "Orario o giorno", "La data o l'orario proposti non vanno bene"],
        ["trasporto", "Trasporto", "Difficoltà a raggiungere la sede"],
        ["paura", "Paura o imbarazzo", "Timore dell'esame o imbarazzo"],
        ["lingua", "Lingua", "Difficoltà con la lingua italiana"],
        ["dimenticanza", "Dimenticanza", "Si è dimenticata dell'appuntamento"],
        ["familiare", "Decide un familiare", "Le decisioni passano da un familiare"],
        ["fatto_fuori", "Già fatto fuori dal programma", "Ha già fatto l'esame altrove"],
        ["altro", "Altro", "Risposta libera non classificata"],
      ],
    );

    // ───────── Cittadini ─────────
    type Cit = { id?: string; first: string; last: string; birth: number; district: string; landline: string | null; mobile: string | null; lang: string; ref?: { name: string; phone: string; rel: string } | null; program: "mammografia" | "cervicale"; demo?: string };
    const year = romeParts(now).y;
    const people: Cit[] = [];
    people.push({ first: "Maria", last: "Rossi", birth: year - 62, district: "Colline", landline: process.env.NUMERO_MARIA || "+39 000 555 0101", mobile: null, lang: "it", ref: { name: "Luca Rossi", phone: process.env.NUMERO_LUCA || "+39 000 555 0303", rel: "figlio" }, program: "mammografia", demo: "maria" });
    people.push({ first: "Giulia", last: "Conti", birth: year - 34, district: "Centro", landline: null, mobile: process.env.NUMERO_GIULIA || "+39 000 555 0202", lang: "it", ref: null, program: "cervicale", demo: "giulia" });
    const districtPick = () => {
      const x = r.next();
      return x < 0.3 ? "Centro" : x < 0.55 ? "Periferia Est" : x < 0.77 ? "Colline" : "Litorale";
    };
    let foreignIdx = 0;
    for (let i = 0; i < 198; i++) {
      const program = i < 138 ? "mammografia" : "cervicale";
      const age = program === "mammografia" ? r.int(50, 69) : r.int(25, 64);
      const district = districtPick();
      const elderly = age >= 65;
      const landlineOnly = r.chance(elderly ? 0.35 : district === "Colline" ? 0.2 : 0.1);
      const foreign = r.chance(district === "Periferia Est" ? 0.14 : 0.05) && foreignIdx < FOREIGN.length * 2;
      const f = foreign ? FOREIGN[foreignIdx++ % FOREIGN.length] : null;
      const hasRef = r.chance(0.25);
      people.push({
        first: f?.first ?? r.pick(F_NAMES),
        last: f?.last ?? r.pick(SURNAMES),
        birth: year - age,
        district,
        landline: landlineOnly || r.chance(0.4) ? fakePhone(r, false) : null,
        mobile: landlineOnly ? null : fakePhone(r, true),
        lang: f?.lang ?? "it",
        ref: hasRef ? { name: `${r.pick(["Marco", "Andrea", "Stefano", "Davide", "Sara", "Elisa", "Paolo"])} ${r.pick(SURNAMES)}`, phone: fakePhone(r, true), rel: r.pick(["figlio", "figlia", "marito", "sorella", "nipote"]) } : null,
        program,
      });
    }
    const { randomUUID } = await import("node:crypto");
    const citizenRows = people.map((p) => [
      p.demo === "maria" ? FIXED.maria : p.demo === "giulia" ? FIXED.giulia : randomUUID(),
      asl.id, p.first, p.last, "F", p.birth, p.district, p.landline, p.mobile, p.lang, r.pick(GP), r.pick(PHARMACIES),
      p.ref?.name ?? null, p.ref?.phone ?? null, p.ref?.rel ?? null, p.demo === "maria" ? "non_recapitato" : r.chance(0.06) ? "non_recapitato" : "valido", p.demo ?? null,
    ]);
    citizenRows.push([FIXED.luca, asl.id, "Luca", "Rossi", "M", year - 38, "Centro", null, process.env.NUMERO_LUCA || "+39 000 555 0303", "it", "dott. Ferraro", "Farmacia Centrale Demo", null, null, null, "valido", "luca"]);
    const citizens = (await insertMany(
      q,
      "citizens",
      ["id", "organization_id", "first_name", "last_name", "sex", "birth_year", "district", "landline", "mobile", "language", "gp_name", "pharmacy", "reference_contact_name", "reference_contact_phone", "reference_contact_relation", "address_status", "demo_key"],
      citizenRows,
      "id, demo_key",
    )) as { id: string; demo_key: string | null }[];
    people.forEach((p, i) => (p.id = citizens[i].id));
    const maria = people[0];
    const giulia = people[1];
    const lucaId = citizens[citizens.length - 1].id;

    // Profili di contatto (alcune preferenze già note dal ciclo precedente).
    await insertMany(
      q,
      "contact_profiles",
      ["citizen_id", "preferred_time_band", "contact_preference", "communication_needs", "language", "updated_source", "delegate_name", "delegate_phone"],
      [
        ...people.map((p) => {
          const known = !p.demo && r.chance(0.25);
          return [
            p.id, known ? r.pick(["mattina", "pomeriggio", "dopo_18"]) : null, known && !p.mobile ? "telefono" : "indifferente",
            !p.demo && r.chance(0.06) ? ["parlare_lentamente"] : [], p.lang, known ? "storico_2024" : "iniziale", null, null,
          ];
        }),
        [lucaId, null, "testo", [], "it", "iniziale", null, null],
      ],
    );

    // ───────── Campagne ─────────
    const [campMammo, campCerv, campOld] = (await insertMany(
      q,
      "prevention_campaigns",
      ["organization_id", "name", "program", "description", "starts_on", "ends_on", "status"],
      [
        [asl.id, "Screening mammografico · ciclo 2026–2027", "mammografia", "Invito biennale per le donne dai 50 ai 69 anni. Lettera con appuntamento già fissato, poi contatto proattivo di Aida.", isoDate(addDays(today, -35)), isoDate(addDays(today, 60)), "active"],
        [asl.id, "Screening cervicale · ciclo 2026–2027", "cervicale", "Pap test dai 25 ai 29 anni, test HPV dai 30 ai 64 anni. Invito con appuntamento e link di conferma.", isoDate(addDays(today, -21)), isoDate(addDays(today, 60)), "active"],
        [asl.id, "Screening mammografico · ciclo 2024–2025", "mammografia", "Ciclo precedente: fonte dello storico dei contatti.", isoDate(addDays(today, -760)), isoDate(addDays(today, -600)), "closed"],
      ],
      "id",
    )) as { id: string }[];
    const [campGiornata] = await insertMany(
      q,
      "prevention_campaigns",
      ["organization_id", "name", "program", "district", "description", "starts_on", "ends_on", "status"],
      [[asl.id, "Giornata di prevenzione · Litorale", "giornata", "Litorale", "Bozza: open day con l'unità mobile e i volontari di Rete Salute Demo.", isoDate(addDays(today, 40)), isoDate(addDays(today, 40)), "draft"]],
      "id",
    ) as { id: string }[];

    // ───────── Eventi di prevenzione ─────────
    // Un evento per (sede, programma) con i posti di screening, come nella migrazione 0006.
    await q.exec(SITE_EVENTS_SQL);
    const ev = (title: string, topic: string, kind: string, participation: string, start: Date, hours: number, place: [string, number, number], extra: { org?: string; capacity?: number | null; audience?: string | null; campaign?: string | null; status?: string; description: string }) => [
      extra.org ?? assocOrg.id, extra.campaign ?? null, topic, kind, title, extra.description, extra.audience ?? null, participation,
      start.toISOString(), new Date(start.getTime() + hours * 3600e3).toISOString(), place[0], place[0], place[1], place[2], extra.capacity ?? null, extra.status ?? "published",
    ];
    const SEDE: [string, number, number] = ["Sede Rete Salute Demo, Via dei Tigli 12", 41.9071, 12.4893];
    const [incontro] = (await insertMany(
      q,
      "prevention_events",
      ["organization_id", "campaign_id", "topic", "kind", "title", "description", "audience", "participation", "starts_at", "ends_at", "place_name", "address", "lat", "lng", "capacity", "status"],
      [
        ev("Come funziona lo screening: incontro informativo", "generale", "informativa", "iscrizione", at(6, 17, 30), 1, SEDE, { capacity: 30, audience: "Tutte e tutti, in particolare chi ha ricevuto una lettera di invito", description: "Un'ora per capire a cosa servono i programmi di screening e come si svolgono gli esami, con materiali del Ministero della Salute. Nessuna valutazione personale." }),
        ev("Sportello prenotazioni assistite", "generale", "sportello", "iscrizione", at(3, 10, 0), 2, ["Casa della Comunità Est", 41.8986, 12.5482], { capacity: 12, description: "Aiuto pratico per spostare un appuntamento, aggiungere un promemoria o capire una lettera di invito." }),
        ev("Accompagnamento di gruppo · Unità mobile Colline", "mammografia", "accompagnamento", "iscrizione", at(nextWeekday(today, 6, 8), 8, 45), 4, ["Piazza del Mercato, Colline", 41.8125, 12.6744], { capacity: 8, audience: "Chi ha un appuntamento di mammografia il sabato all'unità mobile", description: "Partenza in gruppo con i volontari per gli appuntamenti del sabato all'unità mobile." }),
        ev("Caffè della prevenzione", "generale", "incontro", "libero", at(13, 16, 0), 2, ["Biblioteca di quartiere, Litorale", 41.7352, 12.2877], { description: "Incontro informale con le volontarie: domande organizzative, orari, trasporti. Ingresso libero." }),
        ev("Cuore e pressione: misurala con noi", "cuore", "informativa", "iscrizione", at(9, 10, 0), 3, ["Ospedale Centrale", 41.9028, 12.4964], { org: asl.id, capacity: 40, audience: "Adulti dai 40 anni in su", description: "Incontro informativo dell'ASL su pressione arteriosa e stili di vita, con misurazione della pressione per chi lo desidera. Non sostituisce il parere del medico." }),
        ev("Giornata di prevenzione · Litorale", "generale", "incontro", "libero", at(40, 9, 0), 8, ["Lungomare, Litorale", 41.7321, 12.2785], { org: asl.id, campaign: campGiornata.id, status: "draft", description: "Open day con l'unità mobile e i volontari di Rete Salute Demo: informazioni sui programmi di screening e sulle vaccinazioni raccomandate." }),
      ],
      "id",
    )) as { id: string }[];
    await q.all("insert into event_registrations (event_id, citizen_id, share_contact) values ($1, $2, true)", [incontro.id, FIXED.giulia]);

    // ───────── Storico del ciclo precedente (30%): base per i punteggi di canale ─────────
    const hist: unknown[][] = [];
    for (const p of people.slice(2)) {
      if (!r.chance(0.3)) continue;
      const age = year - p.birth;
      const t0 = addDays(today, -700 + r.int(0, 60));
      hist.push([p.id, null, campOld.id, "lettera", "out", t0.toISOString(), r.chance(0.6) ? "consegnato" : "restituita", "synthetic", "{}", "storico"]);
      if (p.mobile) {
        const ok = r.chance(age < 50 ? 0.82 : age < 65 ? 0.7 : 0.45);
        hist.push([p.id, null, campOld.id, "sms", "out", addDays(t0, 3).toISOString(), ok ? "risposto" : "nessuna_risposta", "synthetic", JSON.stringify({ hour: r.pick([10, 13, 18, 19]) }), "storico"]);
      }
      if (r.chance(0.5)) {
        const ok = r.chance(age >= 65 ? 0.65 : 0.5);
        const hour = r.pick([10, 11, 15, 18, 19]);
        hist.push([p.id, null, campOld.id, "voce", "out", addDays(t0, 7).toISOString(), ok ? "risposto" : r.pick(["nessuna_risposta", "segreteria", "occupato"]), "synthetic", JSON.stringify({ hour }), "storico"]);
      }
    }
    await insertMany(q, "contact_events", ["citizen_id", "invitation_id", "campaign_id", "channel", "direction", "occurred_at", "outcome", "origin", "meta", "created_by"], hist);

    // ───────── Inviti e appuntamenti del ciclo corrente ─────────
    const nearest = (district: string) => [0, 1, 2].sort((a, b) => travel[district][a] - travel[district][b]).map((i) => sites[i]);
    const pickSlot = (program: string, district: string, from: number, to: number): SlotRow | undefined => {
      for (const site of nearest(district)) {
        const cands = slots.filter((s) => s.site_id === site.id && s.program === program && !taken.has(s.id) && !reserved.has(s.id) && new Date(s.starts_at) >= addDays(today, from) && new Date(s.starts_at) < addDays(today, to));
        if (cands.length) return cands[r.int(0, Math.min(cands.length - 1, 25))];
      }
      return undefined;
    };

    const statusPlan = (i: number): string => {
      if (i < 32) return "presentata";
      if (i < 68) return "confermato";
      if (i < 76) return "spostato";
      if (i < 88) return "raggiunta";
      if (i < 96) return "rifiutato";
      if (i < 103) return "gia_fatto";
      if (i < 113) return "irraggiungibile";
      if (i < 115) return "disdetto";
      return "inviato";
    };
    const order = people.slice(2).map((p, i) => ({ p, k: r.next(), i }));
    order.sort((a, b) => a.k - b.k);

    const invRows: unknown[][] = [];
    const apptPlan: { citizen: Cit; status: string; slot: SlotRow; invIndex: number; confirmedAt?: Date; via?: string }[] = [];
    const ceRows: unknown[][] = [];
    const barrierPlan: { citizen: Cit; status: string; invIndex: number }[] = [];

    const pushInv = (p: Cit, status: string, invitedDaysAgo: number, letter: "inviata" | "restituita") => {
      invRows.push([p.program === "mammografia" ? campMammo.id : campCerv.id, p.id, status, letter, linkCode(), addDays(today, 45).toISOString(), addDays(now, -invitedDaysAgo).toISOString()]);
      return invRows.length - 1;
    };

    // Maria e Giulia
    const mariaInv = pushInv(maria, "inviato", 16, "restituita");
    taken.add(mariaSlot.id);
    apptPlan.push({ citizen: maria, status: "inviato", slot: mariaSlot, invIndex: mariaInv });
    const giuliaInv = pushInv(giulia, "inviato", 5, "inviata");
    taken.add(giuliaSlot.id);
    apptPlan.push({ citizen: giulia, status: "inviato", slot: giuliaSlot, invIndex: giuliaInv });

    order.forEach(({ p }, idx) => {
      const status = statusPlan(idx);
      const invitedDaysAgo = status === "presentata" ? r.int(24, 34) : r.int(3, 28);
      const invIndex = pushInv(p, status, invitedDaysAgo, r.chance(p.district === "Litorale" ? 0.16 : 0.06) ? "restituita" : "inviata");
      const slot = status === "presentata" ? pickSlot(p.program, p.district, -28, -1) : pickSlot(p.program, p.district, 1, 32);
      if (slot) {
        taken.add(slot.id);
        apptPlan.push({ citizen: p, status, slot, invIndex, confirmedAt: ["presentata", "confermato", "spostato"].includes(status) ? addDays(now, -r.int(0, Math.min(invitedDaysAgo, 26))) : undefined, via: r.pick(["sms", "link", "voce", "voce", "operatore", "app"]) });
      }
      if (["raggiunta", "rifiutato", "irraggiungibile"].includes(status) || (status === "inviato" && r.chance(0.08))) barrierPlan.push({ citizen: p, status, invIndex });
    });

    const invitations = (await insertMany(q, "invitations", ["campaign_id", "citizen_id", "status", "letter_status", "link_code", "link_expires_at", "invited_at"], invRows, "id, citizen_id, campaign_id, status")) as { id: string; citizen_id: string; campaign_id: string; status: string }[];

    // Lettere per tutti
    invitations.forEach((inv, i) => {
      const restituita = invRows[i][3] === "restituita";
      ceRows.push([inv.citizen_id, inv.id, inv.campaign_id, "lettera", "out", invRows[i][6], restituita ? "restituita" : "consegnato", inv.citizen_id === maria.id ? "demo" : "synthetic", "{}", "orchestrator", restituita ? "Lettera tornata indietro: indirizzo non aggiornato." : "Lettera di invito con appuntamento."]);
    });

    const apptRows: unknown[][] = apptPlan.map((a) => {
      const st = a.status === "presentata" ? "completed" : a.status === "confermato" ? "confirmed" : a.status === "spostato" ? "rescheduled" : a.status === "disdetto" ? "cancelled" : "pending";
      const title = a.citizen.program === "mammografia" ? "Mammografia di screening" : "Screening cervicale";
      return [
        a.citizen.id, invitations[a.invIndex].id, asl.id, a.slot.site_id, a.slot.id, title, "screening", a.slot.starts_at, a.citizen.program === "mammografia" ? 20 : 15, st,
        "Porta la tessera sanitaria, la lettera di invito se l'hai e gli esami precedenti se li hai.", a.confirmedAt?.toISOString() ?? null, a.confirmedAt ? a.via ?? null : null,
        a.status === "spostato" ? addDays(new Date(a.slot.starts_at), -r.int(2, 6)).toISOString() : null,
      ];
    });
    const appts = (await insertMany(q, "appointments", ["citizen_id", "invitation_id", "organization_id", "site_id", "slot_id", "title", "kind", "starts_at", "duration_min", "status", "admin_notes", "confirmed_at", "confirmed_via", "rescheduled_from"], apptRows, "id, citizen_id")) as { id: string; citizen_id: string }[];
    await q.all(`update slots set status = 'taken' where id = any($1::uuid[])`, [apptPlan.map((a) => a.slot.id)]);

    // Contatti del ciclo corrente coerenti con lo stato
    apptPlan.forEach((a) => {
      if (a.citizen.demo) return;
      const inv = invitations[a.invIndex];
      const base = new Date(invRows[a.invIndex][6] as string);
      if (["presentata", "confermato", "spostato", "raggiunta", "rifiutato", "gia_fatto", "disdetto"].includes(a.status)) {
        const ch = a.citizen.mobile && a.via !== "voce" ? "sms" : "voce";
        const when = a.confirmedAt ?? addDays(base, r.int(3, 8));
        ceRows.push([a.citizen.id, inv.id, inv.campaign_id, ch, "out", new Date(Math.min(when.getTime(), now.getTime() - 3600e3)).toISOString(), "risposto", "synthetic", JSON.stringify({ hour: romeParts(when).hh }), "voice", ch === "voce" ? "Telefonata dell'assistente: risposta ricevuta." : "SMS con link: risposta ricevuta."]);
      }
    });
    invitations.forEach((inv, i) => {
      if (inv.status !== "irraggiungibile") return;
      const base = new Date(invRows[i][6] as string);
      for (const [d, ch] of [[3, "sms"], [6, "voce"], [10, "voce"], [14, "farmacia"]] as const) {
        ceRows.push([inv.citizen_id, inv.id, inv.campaign_id, ch, "out", addDays(base, d).toISOString(), ch === "voce" ? r.pick(["nessuna_risposta", "segreteria", "occupato"]) : "nessuna_risposta", "synthetic", JSON.stringify({ hour: r.pick([10, 15, 18]) }), "outreach", null]);
      }
    });
    await insertMany(q, "contact_events", ["citizen_id", "invitation_id", "campaign_id", "channel", "direction", "occurred_at", "outcome", "origin", "meta", "created_by", "summary"], ceRows);
    await q.all(`update invitations i set last_contact_at = x.m from (select invitation_id, max(occurred_at) m from contact_events where invitation_id is not null group by invitation_id) x where x.invitation_id = i.id`);

    // ───────── Barriere (~40, di cui 15 "altro": 12 sull'accompagnamento) ─────────
    const bRows: unknown[][] = [];
    let accIdx = 0;
    const colline = barrierPlan.filter((b) => b.citizen.district === "Colline");
    const others = barrierPlan.filter((b) => b.citizen.district !== "Colline");
    const sequence = [...colline, ...others];
    const cats = ["non_serve", "non_serve", "orario", "orario", "trasporto", "paura", "lingua", "dimenticanza", "familiare", "non_ricevuto", "fatto_fuori", "non_serve"];
    sequence.slice(0, 40).forEach((b, idx) => {
      const inv = invitations[b.invIndex];
      let cat: string;
      let text: string | null = null;
      if (accIdx < 12 && (b.citizen.district === "Colline" || idx % 3 === 0)) {
        cat = "altro";
        text = ACCOMPANIMENT_PHRASES[accIdx++];
      } else if (idx % 13 === 5) {
        cat = "altro";
        text = OTHER_PHRASES[idx % OTHER_PHRASES.length];
      } else {
        cat = cats[idx % cats.length];
        if (cat === "lingua" && b.citizen.lang === "it") cat = "orario";
      }
      bRows.push([b.citizen.id, inv.id, inv.campaign_id, b.citizen.district, cat, text, r.chance(0.6) ? "voce" : "sms", addDays(now, -r.int(1, 25)).toISOString()]);
    });
    await insertMany(q, "barriers", ["citizen_id", "invitation_id", "campaign_id", "district", "category_key", "free_text", "source", "created_at"], bRows);

    // ───────── Percorsi, documenti, associazione per i personaggi ─────────
    const mariaAppt = appts.find((a) => a.citizen_id === maria.id)!;
    const giuliaAppt = appts.find((a) => a.citizen_id === giulia.id)!;
    const [mariaPath, giuliaPath, giuliaPath2] = (await insertMany(
      q,
      "care_pathways",
      ["citizen_id", "organization_id", "program", "title", "description", "assigned_by"],
      [
        [maria.id, asl.id, "mammografia", "Screening mammografico", "Programma di prevenzione gratuito ogni due anni dai 50 ai 69 anni.", "Centro Screening · ASL Demo"],
        [giulia.id, asl.id, "cervicale", "Screening cervicale", "Programma di prevenzione gratuito: test HPV ogni cinque anni dai 30 ai 64 anni.", "Centro Screening · ASL Demo"],
        [giulia.id, asl.id, "controllo", "Controllo annuale con il medico di famiglia", "Percorso organizzativo definito dal medico di famiglia. Aida mostra solo date e documenti condivisi.", "Medicina di base · dott.ssa Bellucci (fittizia)"],
      ],
      "id",
    )) as { id: string }[];

    const docs = (await insertMany(
      q,
      "clinical.documents",
      ["citizen_id", "pathway_id", "title", "kind", "is_clinical", "issuer", "shared_by", "shared_by_org", "shared_at", "body"],
      [
        [giulia.id, giuliaPath.id, "Lettera di invito allo screening cervicale", "lettera", false, "Centro Screening · ASL Demo", "Centro Screening · ASL Demo", asl.id, addDays(now, -5).toISOString(), "DOCUMENTO SINTETICO DIMOSTRATIVO.\n\nGentile Giulia Conti, la invitiamo al programma gratuito di screening cervicale. L'appuntamento è indicato qui sotto. Per confermare o cambiare data può usare il link ricevuto via SMS o l'app Aida Personal.\n\nCosa portare: tessera sanitaria, questa lettera."],
        [giulia.id, giuliaPath.id, "Informativa: come si svolge lo screening cervicale", "informativa", false, "Centro Screening · ASL Demo", "Centro Screening · ASL Demo", asl.id, addDays(now, -5).toISOString(), "DOCUMENTO SINTETICO DIMOSTRATIVO — testi generali tratti dalle indicazioni del Ministero della Salute.\n\nLo screening cervicale è gratuito e non serve la ricetta: basta l'invito. Dai 25 ai 29 anni si fa il Pap test ogni tre anni; dai 30 ai 64 anni il test HPV ogni cinque anni.\n\nNei due giorni prima di solito si consiglia di evitare rapporti, lavande e creme vaginali, e di non farlo durante il ciclo."],
        [giulia.id, giuliaPath2.id, "Esito visita di controllo (documento sintetico)", "referto", true, "Ambulatorio di Medicina generale (fittizio)", "dott.ssa Bellucci (fittizia)", asl.id, addDays(now, -240).toISOString(), "DOCUMENTO SINTETICO DIMOSTRATIVO — NESSUN DATO SANITARIO REALE.\n\nQuesto documento simula un referto condiviso da una fonte autorizzata. Aida non lo interpreta: per qualsiasi domanda sul contenuto rivolgersi al medico."],
        [giulia.id, giuliaPath2.id, "Comunicazione del medico: prossimo controllo", "comunicazione", false, "Ambulatorio di Medicina generale (fittizio)", "dott.ssa Bellucci (fittizia)", asl.id, addDays(now, -230).toISOString(), "DOCUMENTO SINTETICO DIMOSTRATIVO.\n\nIl prossimo controllo annuale verrà comunicato dallo studio. Per prenotare può chiamare lo studio nei giorni feriali."],
        [maria.id, mariaPath.id, "Lettera di invito allo screening mammografico", "lettera", false, "Centro Screening · ASL Demo", "Centro Screening · ASL Demo", asl.id, addDays(now, -16).toISOString(), "DOCUMENTO SINTETICO DIMOSTRATIVO.\n\nGentile Maria Rossi, la invitiamo al programma gratuito di screening mammografico. Porti la tessera sanitaria e, se li ha, gli esami precedenti."],
      ],
      "id",
    )) as { id: string }[];

    const stepRows: unknown[][] = [
      [mariaPath.id, maria.id, 1, "invito", "Invito ricevuto", "Lettera con appuntamento già fissato.", addDays(now, -16).toISOString(), "done", "Centro Screening · ASL Demo", "La lettera è tornata indietro: indirizzo da aggiornare.", null, docs[4].id],
      [mariaPath.id, maria.id, 2, "contatto", "Contatto con Aida", "Una telefonata per confermare o scegliere un'altra data.", null, "current", "Aida · Centro Screening", null, null, null],
      [mariaPath.id, maria.id, 3, "appuntamento", "Appuntamento", "Mammografia di screening.", mariaAppt ? apptPlan[0].slot.starts_at : null, "upcoming", "Ospedale Centrale", "Porta la tessera sanitaria e gli esami precedenti, se li hai.", mariaAppt.id, null],
      [mariaPath.id, maria.id, 4, "visita", "Esame effettuato", "Segnato dalla struttura il giorno dell'esame.", null, "upcoming", "Struttura di screening", null, null, null],
      [mariaPath.id, maria.id, 5, "documento", "Esito disponibile", "Se tutto è nella norma arriva per lettera; se serve un approfondimento il centro ti contatta.", null, "upcoming", "Centro Screening · ASL Demo", null, null, null],
      [mariaPath.id, maria.id, 6, "controllo", "Prossimo controllo comunicato dall'ente", "Nel programma la mammografia si ripete ogni due anni.", null, "upcoming", "Centro Screening · ASL Demo", null, null, null],

      [giuliaPath.id, giulia.id, 1, "invito", "Invito ricevuto", "Lettera e SMS con appuntamento.", addDays(now, -5).toISOString(), "done", "Centro Screening · ASL Demo", null, null, docs[0].id],
      [giuliaPath.id, giulia.id, 2, "contatto", "Conferma la tua presenza", "Conferma o scegli un'altra data: bastano due tocchi.", null, "current", "Aida · Centro Screening", null, null, null],
      [giuliaPath.id, giulia.id, 3, "appuntamento", "Appuntamento", "Screening cervicale.", apptPlan[1].slot.starts_at, "upcoming", "Ospedale Centrale", "Porta la tessera sanitaria e la lettera di invito.", giuliaAppt.id, docs[1].id],
      [giuliaPath.id, giulia.id, 4, "visita", "Esame effettuato", "Segnato dalla struttura il giorno dell'esame.", null, "upcoming", "Struttura di screening", null, null, null],
      [giuliaPath.id, giulia.id, 5, "documento", "Esito disponibile", "Il risultato arriva per lettera o nello spazio sanitario dell'app, se condiviso dall'ente.", null, "upcoming", "Centro Screening · ASL Demo", null, null, null],
      [giuliaPath.id, giulia.id, 6, "controllo", "Prossimo controllo comunicato dall'ente", "Il centro comunica quando ripetere il test.", null, "upcoming", "Centro Screening · ASL Demo", null, null, null],

      [giuliaPath2.id, giulia.id, 1, "visita", "Visita di controllo effettuata", "Visita annuale presso lo studio del medico di famiglia.", addDays(now, -240).toISOString(), "done", "Studio dott.ssa Bellucci (fittizio)", null, null, docs[2].id],
      [giuliaPath2.id, giulia.id, 2, "documento", "Documento condiviso dal medico", "Esito della visita, condiviso nello spazio sanitario.", addDays(now, -238).toISOString(), "done", "Studio dott.ssa Bellucci (fittizio)", null, null, docs[2].id],
      [giuliaPath2.id, giulia.id, 3, "controllo", "Prossimo controllo comunicato dal medico", "Lo studio comunicherà la data del controllo annuale.", addDays(now, 120).toISOString(), "upcoming", "Studio dott.ssa Bellucci (fittizio)", "Per prenotare: telefono dello studio nei giorni feriali.", null, docs[3].id],
    ];
    await insertMany(q, "pathway_steps", ["pathway_id", "citizen_id", "position", "kind", "title", "description", "occurs_at", "status", "responsible", "admin_info", "appointment_id", "document_id"], stepRows);

    // Consensi e collegamenti all'associazione (selettivi e revocabili)
    const consents = (await insertMany(
      q,
      "consents",
      ["citizen_id", "subject_kind", "subject_id", "subject_label", "scopes", "method", "evidence", "granted_at"],
      [
        [giulia.id, "association", assoc.id, "Rete Salute Demo", ["contatti", "richieste_supporto", "appuntamenti"], "app", "Collegamento autorizzato dall'app Aida Personal.", addDays(now, -20).toISOString()],
        [maria.id, "association", assoc.id, "Rete Salute Demo", ["contatti", "richieste_supporto"], "modulo", "Modulo di adesione firmato presso la sede dell'associazione (simulato).", addDays(now, -90).toISOString()],
        [giulia.id, "notifications", null, "Notifiche dell'app", ["appuntamenti", "documenti", "associazione"], "app", "Consenso alle notifiche generiche.", addDays(now, -20).toISOString()],
        [giulia.id, "assistant", null, "Assistente Aida", ["dati_organizzativi"], "app", "Uso dell'assistente con i soli dati autorizzati.", addDays(now, -20).toISOString()],
      ],
      "id",
    )) as { id: string }[];
    const memberRows: unknown[][] = [
      [assoc.id, giulia.id, ["contatti", "richieste_supporto", "appuntamenti"], consents[0].id, addDays(now, -20).toISOString()],
      [assoc.id, maria.id, ["contatti", "richieste_supporto"], consents[1].id, addDays(now, -90).toISOString()],
    ];
    const extraMembers = people.slice(2).filter((p) => p.district === "Colline" || p.district === "Litorale").slice(0, 14);
    for (const p of extraMembers) memberRows.push([assoc.id, p.id, ["contatti", "richieste_supporto"], null, addDays(now, -r.int(30, 200)).toISOString()]);
    await insertMany(q, "association_memberships", ["association_id", "citizen_id", "shared_scopes", "consent_id", "linked_at"], memberRows);
    await insertMany(
      q,
      "support_requests",
      ["citizen_id", "association_id", "kind", "message", "status", "created_via", "created_at", "assigned_to"],
      [
        [extraMembers[0].id, assoc.id, "accompagnamento", "Avrei bisogno di un passaggio per l'appuntamento del sabato.", "presa_in_carico", "voce", addDays(now, -3).toISOString(), "Volontario Gianni"],
        [extraMembers[1].id, assoc.id, "organizzativo", "Non riesco a capire come spostare la data.", "nuova", "operatore", addDays(now, -1).toISOString(), null],
        [extraMembers[2].id, assoc.id, "accompagnamento", "Da sola non me la sento, qualcuno può venire con me?", "completata", "app", addDays(now, -12).toISOString(), "Volontaria Rita"],
      ],
    );

    // ───────── Utenti dimostrativi ─────────
    const pw = hashPassword(DEMO_PASSWORD);
    const userRows = DEMO_ACCOUNTS.map((a) => [
      FIXED.users[a.key],
      `${a.key}@demo.aida.local`, pw, a.role, a.name,
      a.role === "institutional_operator" ? asl.id : a.role === "association_operator" ? assocOrg.id : a.role === "administrator" ? platform.id : null,
      a.key === "giulia" ? giulia.id : a.key === "luca" ? lucaId : null,
    ]);
    const users = (await insertMany(q, "app_users", ["id", "email", "password_hash", "role", "display_name", "organization_id", "citizen_id"], userRows, "id, email")) as { id: string; email: string }[];
    const giuliaUser = users.find((u) => u.email.startsWith("giulia"))!;
    const lucaUser = users.find((u) => u.email.startsWith("luca"))!;
    await insertMany(
      q,
      "notifications",
      ["user_id", "citizen_id", "kind", "title", "body", "created_at"],
      [
        [giuliaUser.id, giulia.id, "appuntamento_nuovo", "Nuovo appuntamento", "Il Centro Screening ti ha invitata allo screening cervicale. Conferma o scegli un'altra data.", addDays(now, -5).toISOString()],
        [giuliaUser.id, giulia.id, "associazione", "Rete Salute Demo", "Nuovi turni di accompagnamento il sabato mattina.", addDays(now, -2).toISOString()],
        [giuliaUser.id, giulia.id, "documento", "Nuovo documento", "È disponibile l'informativa sullo screening cervicale.", addDays(now, -5).toISOString()],
        [lucaUser.id, lucaId, "percorso", "Benvenuto in Aida", "Qui troverai i tuoi percorsi e, se qualcuno ti delega, gli appuntamenti delle persone che assisti.", addDays(now, -1).toISOString()],
      ],
    );

    // ───────── Interventi umani aperti, agenti, eventi storici ─────────
    const unreachable = invitations.filter((i) => i.status === "irraggiungibile").slice(0, 3);
    for (const inv of unreachable) {
      await q.all(`insert into human_interventions (kind, citizen_id, invitation_id, organization_id, reason, created_by, created_at) values ('irraggiungibile', $1, $2, $3, 'Cascata completata senza risposta: affidare ai volontari o a un operatore.', 'outreach', $4)`, [inv.citizen_id, inv.id, asl.id, addDays(now, -r.int(1, 4)).toISOString()]);
    }
    await q.all(`insert into human_interventions (kind, citizen_id, organization_id, reason, created_by, created_at, priority) values ('richiamata', $1, $2, 'La persona ha chiesto di parlare con un operatore del centro.', 'voice', $3, 'alta')`, [order[80].p.id, asl.id, addDays(now, -1).toISOString()]);

    await insertMany(
      q,
      "agents",
      ["key", "name", "description", "functions", "consumes", "produces", "ops_count", "last_activity_at", "last_activity"],
      AGENTS.map((a) => [a.key, a.name, a.description, JSON.stringify(a.functions), a.consumes, a.produces, a.key === "guardian" ? 1820 : r.int(120, 900), addDays(now, -r.int(0, 2)).toISOString(), "storico sintetico"]),
    );

    const evRows: unknown[][] = [];
    for (const inv of invitations.slice(0, 60)) {
      if (["confermato", "spostato"].includes(inv.status)) {
        evRows.push(["appointment.confirmed", "agent", "Appuntamento confermato (storico sintetico)", inv.citizen_id, inv.id, asl.id, ["orchestrator", "scheduling"], "synthetic", addDays(now, -r.int(1, 20)).toISOString()]);
      }
    }
    evRows.push(["system.seeded", "system", "Dati sintetici caricati: 200 persone, 2 campagne attive, 3 sedi, Rete Salute Demo.", null, null, asl.id, ["orchestrator"], "synthetic", now.toISOString()]);
    await insertMany(q, "system_events", ["type", "actor_kind", "summary", "citizen_id", "invitation_id", "organization_id", "agents", "origin", "created_at"], evRows);
    await seedAssociationCampaigns(q);
  });
}

function isoDate(d: Date) {
  const p = romeParts(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

function nextWeekday(today: Date, wd: number, minOffset: number) {
  let o = minOffset;
  while (romeWeekday(addDays(today, o)) !== wd) o++;
  return o;
}
