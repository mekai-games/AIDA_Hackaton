import "server-only";
import type { Q } from "../db";
import { addDays, dayLong, romeParts } from "../util";

/**
 * Outreach Agent — logica statistica spiegabile (documento di progetto, sez. 11).
 * punteggio = (risposte della persona sul canale + K × tasso del gruppo) / (tentativi della persona + K), K = 3.
 * Gruppo = fascia d'età (<50, 50-64, 65+) × tipo di telefono (solo fisso / cellulare).
 * Nessun dato clinico entra nel calcolo. La spiegazione è generata da regole, non dal modello linguistico.
 */
export const K = 3;
export type Channel = "sms" | "voce" | "farmacia" | "volontario";
const INVASIVENESS: Channel[] = ["sms", "voce", "farmacia", "volontario"];
export const CHANNEL_LABEL: Record<string, string> = { sms: "SMS con link", voce: "Chiamata vocale", farmacia: "Farmacia o medico", volontario: "Volontario", lettera: "Lettera", app: "App Aida Personal", link: "Link di conferma", operatore: "Operatore", medico: "Medico di famiglia" };
const BAND_LABEL: Record<string, string> = { mattina: "in mattinata", pomeriggio: "nel pomeriggio", sera: "in serata", dopo_18: "dopo le 18:00", indifferente: "in qualsiasi fascia" };
const PRIOR: Record<Channel, number> = { sms: 0.7, voce: 0.55, farmacia: 0.4, volontario: 0.5 };

export const ageBand = (age: number) => (age < 50 ? "<50" : age < 65 ? "50-64" : "65+");
export const phoneType = (c: { mobile: string | null }) => (c.mobile ? "cellulare" : "solo_fisso");

export interface GroupStats {
  rates: Record<string, Record<Channel, { attempts: number; responses: number; rate: number }>>;
  bestBand: Record<string, string>;
}

let statsCache: { at: number; v: GroupStats } | null = null;

export async function groupStats(q: Q): Promise<GroupStats> {
  if (statsCache && Date.now() - statsCache.at < 15_000) return statsCache.v;
  const rows = await q.all<{ grp: string; channel: Channel; attempts: number; responses: number }>(
    `select (case when extract(year from now()) - c.birth_year < 50 then '<50' when extract(year from now()) - c.birth_year < 65 then '50-64' else '65+' end)
              || '|' || (case when c.mobile is null then 'solo_fisso' else 'cellulare' end) as grp,
            (case when e.channel in ('farmacia','medico') then 'farmacia' else e.channel end) as channel,
            count(*)::int as attempts, count(*) filter (where e.outcome = 'risposto')::int as responses
     from contact_events e join citizens c on c.id = e.citizen_id
     where e.direction = 'out' and e.channel in ('sms','voce','farmacia','medico','volontario') and e.outcome not in ('in_corso','bloccato')
     group by 1, 2`,
  );
  const rates: GroupStats["rates"] = {};
  for (const r of rows) {
    rates[r.grp] ??= {} as Record<Channel, { attempts: number; responses: number; rate: number }>;
    rates[r.grp][r.channel] = { attempts: r.attempts, responses: r.responses, rate: r.attempts ? r.responses / r.attempts : PRIOR[r.channel] };
  }
  const bands = await q.all<{ grp: string; band: string; ok: number }>(
    `select (case when extract(year from now()) - c.birth_year < 50 then '<50' when extract(year from now()) - c.birth_year < 65 then '50-64' else '65+' end)
              || '|' || (case when c.mobile is null then 'solo_fisso' else 'cellulare' end) as grp,
            (case when (e.meta->>'hour')::int < 13 then 'mattina' when (e.meta->>'hour')::int < 18 then 'pomeriggio' else 'dopo_18' end) as band,
            count(*) filter (where e.outcome = 'risposto')::int as ok
     from contact_events e join citizens c on c.id = e.citizen_id
     where e.meta ? 'hour' and e.channel in ('sms','voce') group by 1, 2`,
  );
  const bestBand: Record<string, string> = {};
  for (const b of bands) if (!bestBand[b.grp] || b.ok > (bands.find((x) => x.grp === b.grp && x.band === bestBand[b.grp])?.ok ?? 0)) bestBand[b.grp] = b.band;
  const v = { rates, bestBand };
  statsCache = { at: Date.now(), v };
  return v;
}

export function invalidateGroupStats() {
  statsCache = null;
}

export interface NextContact {
  channel: Channel | null;
  channelLabel: string;
  timeBand: string | null;
  timeBandLabel: string;
  notBefore: string | null;
  headline: string;
  reasons: string[];
  scores: { channel: Channel; label: string; score: number; attempts: number; responses: number; groupRate: number; available: boolean }[];
  status: "contattare" | "attendere" | "operatore" | "nessun_contatto" | "completato";
  group: string;
}

export async function computeNextContact(q: Q, citizenId: string, invitationId?: string | null): Promise<NextContact> {
  const c = await q.one<{ birth_year: number; mobile: string | null; landline: string | null; pharmacy: string | null; first_name: string; district: string; reference_contact_name: string | null }>(
    "select birth_year, mobile, landline, pharmacy, first_name, district, reference_contact_name from citizens where id = $1",
    [citizenId],
  );
  if (!c) throw new Error("cittadino non trovato");
  const profile = await q.one<{ preferred_time_band: string | null; preferred_channel: string | null; do_not_contact: boolean; contact_preference: string; delegate_name: string | null; communication_needs: string[] }>(
    "select preferred_time_band, preferred_channel, do_not_contact, contact_preference, delegate_name, communication_needs from contact_profiles where citizen_id = $1",
    [citizenId],
  );
  const inv = invitationId
    ? await q.one<{ status: string; invited_at: string; letter_status: string }>("select status, invited_at, letter_status from invitations where id = $1", [invitationId])
    : null;
  const events = await q.all<{ channel: string; outcome: string; occurred_at: string; meta: Record<string, unknown> }>(
    "select channel, outcome, occurred_at, meta from contact_events where citizen_id = $1 and direction = 'out' order by occurred_at desc",
    [citizenId],
  );
  const facts = await q.all<{ field: string; value: string; source_quote: string; created_at: string; status: string }>(
    "select field, value, source_quote, created_at, status from extracted_facts where citizen_id = $1 and status <> 'rejected' order by created_at desc",
    [citizenId],
  );
  const age = new Date().getFullYear() - c.birth_year;
  const group = `${ageBand(age)}|${phoneType(c)}`;
  const stats = await groupStats(q);
  const reasons: string[] = [];

  const base = (status: NextContact["status"], headline: string): NextContact => ({ channel: null, channelLabel: "—", timeBand: null, timeBandLabel: "—", notBefore: null, headline, reasons, scores: [], status, group });

  if (profile?.do_not_contact) {
    reasons.push("La persona ha chiesto di non essere contattata: Aida rispetta il rifiuto.");
    return base("nessun_contatto", "Nessun contatto");
  }
  if (inv && ["confermato", "spostato", "presentata"].includes(inv.status)) {
    reasons.push("Appuntamento già confermato: resta solo il promemoria del giorno prima.");
    return base("completato", "Solo promemoria il giorno prima");
  }
  if (inv && ["rifiutato", "gia_fatto"].includes(inv.status)) {
    reasons.push(inv.status === "rifiutato" ? "Ha detto di no: Aida non insiste." : "Ha già fatto l'esame fuori dal programma: registrato, nessuna insistenza.");
    return base("nessun_contatto", "Nessun ulteriore contatto");
  }

  const available: Record<Channel, boolean> = { sms: Boolean(c.mobile), voce: Boolean(c.mobile || c.landline), farmacia: Boolean(c.pharmacy), volontario: true };
  const scores = INVASIVENESS.map((ch) => {
    const mine = events.filter((e) => (ch === "farmacia" ? ["farmacia", "medico"].includes(e.channel) : e.channel === ch) && e.outcome !== "in_corso" && e.outcome !== "bloccato");
    const attempts = mine.length;
    const responses = mine.filter((e) => e.outcome === "risposto").length;
    const gr = stats.rates[group]?.[ch]?.rate ?? PRIOR[ch];
    const score = (responses + K * gr) / (attempts + K);
    return { channel: ch, label: CHANNEL_LABEL[ch], score: Number(score.toFixed(3)), attempts, responses, groupRate: Number(gr.toFixed(3)), available: available[ch] };
  });

  // Cascata: dopo 3 tentativi senza risposta → farmacia/medico; dopo 18 giorni → volontari o operatore.
  const failed = events.filter((e) => ["sms", "voce"].includes(e.channel) && ["nessuna_risposta", "segreteria", "occupato", "numero_errato"].includes(e.outcome)).length;
  const daysSinceInvite = inv ? (Date.now() - new Date(inv.invited_at).getTime()) / 86400e3 : 0;
  let pool = scores.filter((s) => s.available && (s.channel === "sms" || s.channel === "voce"));
  if (failed >= 3) {
    pool = scores.filter((s) => s.available && s.channel === "farmacia");
    reasons.push(`${failed} tentativi senza risposta: la cascata passa a farmacia o medico di famiglia.`);
  }
  if (daysSinceInvite >= 18 && failed >= 3) {
    pool = scores.filter((s) => s.channel === "volontario");
    reasons.push(`Sono passati ${Math.floor(daysSinceInvite)} giorni dall'invito: il caso va ai volontari o a un operatore.`);
  }
  if (profile?.contact_preference === "testo" && available.sms) pool = pool.filter((s) => s.channel !== "voce").length ? pool.filter((s) => s.channel !== "voce") : pool;
  if (profile?.contact_preference === "telefono") pool = pool.filter((s) => s.channel !== "sms").length ? pool.filter((s) => s.channel !== "sms") : pool;
  pool.sort((a, b) => b.score - a.score || INVASIVENESS.indexOf(a.channel) - INVASIVENESS.indexOf(b.channel));
  const best = pool[0] ?? scores.find((s) => s.available) ?? null;

  // Fascia oraria: preferenza nota (con la frase di origine) o fascia migliore del gruppo.
  const bandFact = facts.find((f) => f.field === "fascia_oraria");
  const band = profile?.preferred_time_band ?? stats.bestBand[group] ?? "mattina";
  if (bandFact) reasons.push(`Ha detto «${bandFact.source_quote}» (${dayLong(bandFact.created_at)}).`);
  else if (profile?.preferred_time_band) reasons.push(`Fascia oraria preferita registrata nel profilo: ${BAND_LABEL[band]}.`);
  else reasons.push(`Nessuna preferenza nota: si usa la fascia in cui il suo gruppo risponde di più (${BAND_LABEL[band]}).`);

  if (best) {
    const lastSame = events.find((e) => e.channel === best.channel);
    if (best.attempts === 0) {
      reasons.unshift(`Le persone del suo gruppo (${ageBand(age)} anni, ${phoneType(c) === "cellulare" ? "con cellulare" : "solo telefono fisso"}) rispondono a ${best.label.toLowerCase()} nel ${Math.round(best.groupRate * 100)}% dei casi; nessun contatto precedente su questo canale.`);
    } else {
      reasons.unshift(`${best.responses} risposte su ${best.attempts} tentativi via ${best.label.toLowerCase()}; tasso del gruppo ${Math.round(best.groupRate * 100)}% (K = ${K}).`);
    }
    const otherFails = scores.filter((s) => s.channel !== best.channel && s.attempts > 0 && s.responses === 0);
    for (const o of otherFails) reasons.push(`${o.attempts} ${o.label.toLowerCase()} senza risposta.`);
    if (!c.mobile) reasons.push("Ha solo il telefono fisso: niente SMS, si usa la voce.");
    if (inv?.letter_status === "restituita") reasons.push("La lettera è tornata indietro: l'invito non è mai arrivato davvero.");
    if (profile?.delegate_name) reasons.push(`Delegato registrato: ${profile.delegate_name}.`);
    if (profile?.communication_needs?.includes("parlare_lentamente")) reasons.push("Esigenza registrata: parlare lentamente, frasi brevi.");
    // Pause tra un tentativo e l'altro: 3 giorni dopo lettera o SMS, 4 dopo una chiamata; max 1 contatto al giorno.
    let notBefore: Date | null = null;
    const last = events[0];
    if (last) {
      const gap = last.channel === "voce" ? 4 : 3;
      const nb = addDays(new Date(last.occurred_at), gap);
      if (nb.getTime() > Date.now()) {
        notBefore = nb;
        reasons.push(`Pausa tra i tentativi: ultimo contatto (${CHANNEL_LABEL[last.channel] ?? last.channel}) ${dayLong(last.occurred_at)}, prossimo non prima di ${dayLong(nb)}.`);
      }
    }
    void lastSame;
    const status: NextContact["status"] = best.channel === "volontario" ? "operatore" : notBefore ? "attendere" : "contattare";
    const tl = best.channel === "sms" || best.channel === "voce" ? ` ${BAND_LABEL[band]}` : "";
    return {
      channel: best.channel,
      channelLabel: best.label,
      timeBand: band,
      timeBandLabel: BAND_LABEL[band] ?? band,
      notBefore: notBefore?.toISOString() ?? null,
      headline: `${best.label}${tl}`,
      reasons,
      scores,
      status,
      group,
    };
  }
  reasons.push("Nessun canale disponibile: serve un operatore per aggiornare i recapiti.");
  return { ...base("operatore", "Affidare a un operatore"), scores };
}

/** Ora "tipica" della fascia, per spiegare quando partirà il contatto. */
export function bandHour(band: string | null) {
  return band === "dopo_18" || band === "sera" ? 18 : band === "pomeriggio" ? 15 : 10;
}
export const currentHour = () => romeParts(new Date()).hh;
