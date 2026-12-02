import "server-only";
import { type Q, withSystem } from "../db";
import { env } from "../env";
import { addDays, romeParts, startOfRomeDay } from "../util";

/**
 * Campagne attive delle associazioni. Nel prototipo le associazioni e le campagne sono fittizie
 * ("Demo" nel nome): nessun riferimento a enti reali, nessuna indicazione clinica.
 */

const ID = {
  reteSalute: "a1da0000-0000-4000-8000-000000000010",
  orgLilla: "a1da0000-0000-4000-8000-000000000301",
  orgLitorale: "a1da0000-0000-4000-8000-000000000302",
  lilla: "a1da0000-0000-4000-8000-000000000311",
  litorale: "a1da0000-0000-4000-8000-000000000312",
};

const giorno = (d: Date) => {
  const p = romeParts(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};

/** Crea associazioni e campagne dimostrative. Idempotente: non tocca nulla se esistono già. */
export async function seedAssociationCampaigns(q: Q) {
  const base = await q.one("select 1 from associations where id = $1", [ID.reteSalute]);
  if (!base) return;
  if (await q.one("select 1 from association_campaigns limit 1")) return;
  const oggi = startOfRomeDay(new Date());

  await q.all(
    `insert into organizations (id, kind, name, short_name, description, phone, email, address, hours) values
     ($1, 'association', 'Nastro Lilla Demo', 'Nastro Lilla', 'Associazione fittizia per l''informazione sulla prevenzione al femminile.', '+39 000 000 0201', 'info@nastrolilla.demo', 'Via delle Viole 3, Distretto Centro', 'Mar e Ven 9:30–12:30'),
     ($2, 'association', 'Volontari del Litorale Demo', 'Volontari del Litorale', 'Associazione fittizia di trasporto solidale.', '+39 000 000 0301', 'passaggi@litorale.demo', 'Lungomare Nord 40, Litorale', 'Lun–Sab 8:00–14:00')
     on conflict (id) do nothing`,
    [ID.orgLilla, ID.orgLitorale],
  );
  await q.all(
    `insert into associations (id, organization_id, name, description, referent_name, referent_role, phone, email, address, hours, services) values
     ($1, $2, 'Nastro Lilla Demo', 'Volontarie che portano nei quartieri informazioni sui programmi di screening, con materiali delle fonti ufficiali.', 'Marta Galli', 'Coordinatrice sportelli', '+39 000 000 0201', 'info@nastrolilla.demo', 'Via delle Viole 3, Distretto Centro', 'Mar e Ven 9:30–12:30', '[]'),
     ($3, $4, 'Volontari del Litorale Demo', 'Autisti volontari che accompagnano agli appuntamenti chi non ha un mezzo.', 'Sergio Neri', 'Responsabile trasporti', '+39 000 000 0301', 'passaggi@litorale.demo', 'Lungomare Nord 40, Litorale', 'Lun–Sab 8:00–14:00', '[]')
     on conflict (id) do nothing`,
    [ID.lilla, ID.orgLilla, ID.litorale, ID.orgLitorale],
  );

  const righe: [string, string, string, string, string, string, number, number][] = [
    [
      ID.reteSalute,
      "Dicembre, ti accompagniamo noi",
      "Per tutto il mese un volontario può accompagnarti a ogni appuntamento di screening.",
      "Per tutto dicembre i volontari di Rete Salute accompagnano a piedi, in auto o con i mezzi chi ha un appuntamento di screening. Ti aspettano all'ingresso, restano con te e ti riportano a casa.",
      "Chiedi aiuto dall'app o chiama l'associazione almeno due giorni prima.",
      "Tutto il territorio",
      -12, 29,
    ],
    [
      ID.lilla,
      "Sportelli della prevenzione al mercato",
      "Ogni sabato un banco informativo nei mercati di quartiere.",
      "Le volontarie spiegano come funzionano i programmi di screening gratuiti, chi viene invitato e come si prenota. I materiali vengono dal Ministero della Salute e dall'ISS. Non si fanno visite né valutazioni personali.",
      "Passa al banco il sabato dalle 9 alle 12. Non serve prenotare.",
      "Mercati del Centro e delle Colline",
      -20, 40,
    ],
    [
      ID.litorale,
      "Un passaggio allo screening",
      "Un autista volontario ti porta all'appuntamento e ti riporta a casa.",
      "Per chi vive sul Litorale e non ha un mezzo: un autista volontario passa a prenderti, ti accompagna alla sede dello screening e ti riporta a casa. Il servizio è gratuito.",
      "Chiama l'associazione almeno tre giorni prima dell'appuntamento.",
      "Litorale",
      -5, 60,
    ],
    [
      ID.reteSalute,
      "Ottobre in rosa",
      "Incontri informativi sulla prevenzione senologica.",
      "Ciclo di incontri informativi concluso.",
      "Campagna conclusa.",
      "Distretto Centro",
      -70, -31,
    ],
  ];
  for (const [aid, title, summary, body, how, area, da, a] of righe) {
    await q.all(
      `insert into association_campaigns (association_id, title, summary, body, how_to_join, area, starts_on, ends_on)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [aid, title, summary, body, how, area, giorno(addDays(oggi, da)), giorno(addDays(oggi, a))],
    );
  }
}

let pronto: Promise<void> | null = null;
/** Sul database demo già avviato le campagne nascono alla prima lettura (senza ripristinare i dati). */
export function ensureDemoCampaigns() {
  if (!env().demoMode) return Promise.resolve();
  pronto ??= withSystem((q) => seedAssociationCampaigns(q)).catch((e) => {
    pronto = null;
    throw e;
  });
  return pronto;
}

const PERIODO = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" });

/** "Fino al 31 dicembre", "Fino all'11 gennaio" */
function finoAl(giorno: string) {
  const testo = PERIODO.format(new Date(`${giorno}T12:00:00Z`));
  return /^(1|8|11) /.test(testo) ? `Fino all'${testo}` : `Fino al ${testo}`;
}

export async function activeCampaigns(q: Q, linkedAssociationId: string | null) {
  const rows = await q.all<{ id: string; title: string; summary: string; body: string; how_to_join: string; area: string; starts_on: string; ends_on: string; association_id: string; name: string; phone: string | null; address: string | null; referent_name: string }>(
    `select c.id, c.title, c.summary, c.body, c.how_to_join, c.area, c.starts_on::text, c.ends_on::text,
            a.id as association_id, a.name, a.phone, a.address, a.referent_name
     from association_campaigns c join associations a on a.id = c.association_id
     where c.published and c.starts_on <= current_date and c.ends_on >= current_date
     order by (a.id = $1) desc, c.ends_on`,
    [linkedAssociationId],
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    body: r.body,
    howToJoin: r.how_to_join,
    area: r.area,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    periodLabel: finoAl(r.ends_on),
    association: { id: r.association_id, name: r.name, phone: r.phone, address: r.address, referent: r.referent_name },
    isLinked: r.association_id === linkedAssociationId,
  }));
}
