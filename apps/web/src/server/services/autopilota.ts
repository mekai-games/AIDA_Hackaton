import "server-only";
import type { SessionUser } from "../auth";
import { bus } from "../bus";
import { type Q, withAgent } from "../db";
import { env } from "../env";
import { GuardianBlock } from "../errors";
import { emit, eseguiFuori, newCorrelation, openIntervention, track } from "../events";
import { assertCanContact } from "../guardian";
import { F_NAMES, GP, PHARMACIES, SURNAMES } from "../seed";
import { dayShort, linkCode, romeDate, romeParts, timeShort } from "../util";
import { assicuraCasi, propostaVolontario } from "./casi";
import { sendInvitationSms } from "./messaging";
import { CHANNEL_LABEL, computeNextContact, invalidateGroupStats, type NextContact } from "./outreach";
import { completeAppointment, confirmAppointment, rescheduleAppointment } from "./scheduling";

/**
 * Aida al lavoro: il ciclo che contatta le persone senza operatore.
 * A ogni battito prende una persona che oggi va contattata, usa il canale che l'Outreach Agent ha scelto
 * (SMS, voce, farmacia), registra l'esito, ricorda il canale che funziona e, se la cascata si esaurisce,
 * apre un caso con il volontario più adatto. Tutto passa dal Guardian (limiti, rifiuti, campagne attive).
 *
 * Più cose succedono insieme, come in una giornata vera: gli esiti di contatti diversi maturano in parallelo,
 * e intorno ai contatti si muove il resto della rete (persone che spostano la data dal link, promemoria del
 * giorno prima, presenze segnate dal gestionale, volontari che chiudono un caso). Quando le persone da
 * contattare oggi finiscono, il gestionale dell'ente manda un nuovo lotto di inviti: il Guardian resta
 * intatto (una persona non riceve mai più di un contatto al giorno), entrano persone nuove.
 *
 * Solo dati sintetici e canali simulati: le risposte delle persone sono estratte con la probabilità
 * stimata dall'Outreach Agent per quel canale. Restano fuori le persone delle dimostrazioni guidate
 * (Maria, Giulia…) e chi ha un account nell'app, che risponde davvero.
 */

const BATTITO_MS = 3000;
/** Nuovi inviti dal gestionale: persone per lotto e pausa minima tra due lotti. Nessun tetto: Aida non si ferma. */
const LOTTO = 6;
const PAUSA_LOTTI_MS = 20_000;
/** Un battito rimasto appeso (una query che non torna) non blocca il ciclo oltre questo tempo. */
const BATTITO_APPESO_MS = 60_000;

interface Seguito {
  quando: number;
  risponde: boolean;
  contactEventId: string;
  citizenId: string;
  invitationId: string;
  nome: string;
  canale: "sms" | "farmacia";
  correlationId: string;
}
interface Stato {
  attivo: boolean;
  timer: ReturnType<typeof setInterval> | null;
  inCorso: boolean;
  inCorsoDa?: number;
  coda: Seguito[];
  ultimo: { at: string; testo: string } | null;
  lotti?: { ultimo: number };
}

const g = globalThis as unknown as { __aidaAutopilota?: Stato };
const stato = (): Stato => (g.__aidaAutopilota ??= { attivo: env().demoMode && process.env.AIDA_AUTOPILOTA !== "off", timer: null, inCorso: false, coda: [], ultimo: null });
const scegli = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

export function statoAutopilota() {
  const s = stato();
  return { attivo: s.attivo, inCoda: s.coda.length, ultimo: s.ultimo, battitoMs: BATTITO_MS };
}

export function impostaAutopilota(user: SessionUser, attivo: boolean) {
  const s = stato();
  s.attivo = attivo;
  if (attivo) avviaAutopilota();
  void withAgent("orchestrator", (q) =>
    emit(q, { type: "autopilot.status", summary: attivo ? "Aida riprende a contattare le persone da sola" : "Aida al lavoro messa in pausa da un operatore", agents: ["orchestrator"], actorKind: "operator", actorId: user.id, organizationId: user.organizationId }),
  ).catch(() => {});
  return statoAutopilota();
}

/** Avvia il battito una sola volta per processo (idempotente, anche dopo un ricaricamento del modulo). */
export function avviaAutopilota() {
  const s = stato();
  if (s.timer) return;
  eseguiFuori(() => {
    s.timer = setInterval(() => void battito(), BATTITO_MS);
    s.timer.unref?.();
  });
}

async function battito(forza = false) {
  const s = stato();
  // Aida lavora finché qualcuno ha il gestionale aperto (il flusso dal vivo è l'unico ascoltatore del bus).
  if (!s.attivo || (!forza && bus.listenerCount("event") === 0)) return;
  if (s.inCorso && Date.now() - (s.inCorsoDa ?? 0) < BATTITO_APPESO_MS) return;
  s.inCorso = true;
  const mio = (s.inCorsoDa = Date.now());
  try {
    await passo(assicuraCasi);
    // Gli esiti maturi arrivano insieme: più persone rispondono nello stesso momento.
    const ora = Date.now();
    const dovuti = s.coda.filter((x) => x.quando <= ora).slice(0, 3);
    s.coda = s.coda.filter((x) => !dovuti.includes(x));
    for (const x of dovuti) await passo(() => esito(x));
    // Nuovi contatti: in media uno ogni cinque secondi, a volte due insieme.
    const nuovi = Math.random() < 0.5 ? (Math.random() < 0.3 ? 2 : 1) : 0;
    for (let i = 0; i < nuovi; i++) await passo(prossimoContatto);
    // Intorno ai contatti si muove il resto della rete.
    if (Math.random() < 0.35) await passo(rete);
  } finally {
    // Se nel frattempo è partito un altro battito (questo era appeso), il semaforo è suo.
    if (s.inCorsoDa === mio) s.inCorso = false;
  }
}

/** Un errore in un'attività non ferma le altre dello stesso battito. */
async function passo(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof GuardianBlock)) console.error("[aida] al lavoro", e);
  }
}

const fasciaOra = () => {
  const h = romeParts(new Date()).hh;
  return h < 13 ? "mattina" : h < 18 ? "pomeriggio" : "dopo_18";
};
const punteggio = (n: NextContact, ch: string) => n.scores.find((x) => x.channel === ch)?.score ?? 0.4;

interface Candidata { id: string; citizen_id: string; campaign_id: string; organization_id: string; first_name: string; last_name: string; mobile: string | null }

async function prossimoContatto() {
  const scelta = await withAgent("outreach", async (q) => {
    const rows = await q.all<Candidata>(
      `select i.id, i.citizen_id, i.campaign_id, c.organization_id, c.first_name, c.last_name, c.mobile
       from invitations i join citizens c on c.id = i.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id
       left join contact_profiles p on p.citizen_id = c.id
       where pc.status = 'active' and c.demo_key is null and i.status in ('inviato', 'raggiunta')
         and coalesce(p.do_not_contact, false) = false
         and not exists (select 1 from app_users u where u.citizen_id = c.id)
         and not exists (select 1 from human_interventions h where h.citizen_id = c.id and h.status <> 'done')
         and not exists (select 1 from contact_events e where e.citizen_id = c.id and e.direction = 'out' and e.outcome <> 'bloccato' and e.occurred_at >= date_trunc('day', now()))
       order by i.last_contact_at nulls first, random() limit 12`,
    );
    for (const r of rows) {
      const n = await computeNextContact(q, r.citizen_id, r.id);
      if ((n.status === "contattare" && n.channel && n.channel !== "volontario") || n.status === "operatore") return { r, n };
    }
    return null;
  });
  if (!scelta) return nuoviInviti();
  const { r, n } = scelta;
  const corr = newCorrelation();
  const nome = `${r.first_name} ${r.last_name.charAt(0)}.`;
  if (n.status === "operatore") return apriCaso(r, n, corr);
  if (n.channel === "sms") {
    const out = await withAgent("outreach", (q) => sendInvitationSms(q, r.id, null, { from: "outreach", correlationId: corr }));
    if (!out.sent) return;
    const ce = await withAgent("outreach", (q) => q.one<{ id: string }>("select id from contact_events where citizen_id = $1 and channel = 'sms' order by occurred_at desc limit 1", [r.citizen_id]));
    if (ce) accoda({ contactEventId: ce.id, citizenId: r.citizen_id, invitationId: r.id, nome, canale: "sms", correlationId: corr, risponde: Math.random() < punteggio(n, "sms") });
    nota(`SMS a ${nome}`);
    return;
  }
  if (n.channel === "voce") return chiamata(r, n, corr, nome);
  if (n.channel === "farmacia") return farmacia(r, n, corr, nome);
}

function accoda(x: Omit<Seguito, "quando">) {
  stato().coda.push({ ...x, quando: Date.now() + 6000 + Math.random() * 12000 });
}
function nota(testo: string) {
  stato().ultimo = { at: new Date().toISOString(), testo };
}

/** Telefonata automatica (canale simulato): esito estratto con la probabilità stimata per la persona. */
async function chiamata(r: Candidata, n: NextContact, corr: string, nome: string) {
  await withAgent("voice", (q) =>
    track(q, "voice", "chiamata_automatica", { invitationId: r.id }, async () => {
      await assertCanContact(q, { citizenId: r.citizen_id, invitationId: r.id, channel: "voce" });
      const risponde = Math.random() < punteggio(n, "voce");
      const mancata = ["nessuna_risposta", "segreteria", "occupato"][Math.floor(Math.random() * 3)];
      const outcome = risponde ? "risposto" : mancata;
      const ce = await q.one<{ id: string }>(
        `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, origin, meta, created_by, summary, duration_s)
         values ($1,$2,$3,'voce','out',$4,'simulated',$5,'autopilota',$6,$7) returning id`,
        [r.citizen_id, r.id, r.campaign_id, outcome, JSON.stringify({ hour: romeParts(new Date()).hh, simulated: true }), `Chiamata automatica · ${risponde ? "risposto" : mancata.replace("_", " ")}`, risponde ? 70 + Math.floor(Math.random() * 120) : 0],
      );
      await q.all("update invitations set last_contact_at = now() where id = $1", [r.id]);
      invalidateGroupStats();
      await emit(q, {
        type: "outreach.call",
        summary: `Aida chiama ${nome} ${r.mobile ? "sul cellulare" : "sul fisso"} · ${risponde ? "ha risposto" : mancata === "segreteria" ? "segreteria" : mancata === "occupato" ? "occupato" : "nessuna risposta"} · simulata`,
        agents: ["orchestrator", "outreach", "voice"],
        citizenId: r.citizen_id,
        invitationId: r.id,
        organizationId: r.organization_id,
        correlationId: corr,
        origin: "simulated",
        payload: { contactEventId: ce?.id, outcome, risponde },
      });
      if (!risponde) return nota(`Chiamata a ${nome}: ${mancata.replace("_", " ")}`);
      const tiro = Math.random();
      if (tiro < 0.68 && (await conferma(q, r, "voce", corr))) {
        await impara(q, r.citizen_id, "voce", nome, corr, r.organization_id);
        return nota(`${nome} conferma al telefono`);
      }
      if (tiro < 0.88) {
        const cat = ["orario", "trasporto", "non_serve", "paura", "dimenticanza", "familiare"][Math.floor(Math.random() * 6)];
        const d = await q.one<{ district: string }>("select district from citizens where id = $1", [r.citizen_id]);
        await q.all("insert into barriers (citizen_id, invitation_id, campaign_id, district, category_key, free_text, source) values ($1,$2,$3,$4,$5,null,'voce')", [r.citizen_id, r.id, r.campaign_id, d?.district ?? "Centro", cat]);
        await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'inviato'", [r.id]);
        await emit(q, { type: "barrier.recorded", summary: `Barriera registrata (${cat.replace("_", " ")}) · distretto ${d?.district ?? ""}`, agents: ["voice", "insight"], citizenId: r.citizen_id, invitationId: r.id, organizationId: r.organization_id, correlationId: corr, origin: "simulated", payload: { category: cat } });
        return nota(`${nome}: motivo registrato`);
      }
      await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'inviato'", [r.id]);
      await openIntervention(q, { kind: "richiamata", reason: `${nome} ha chiesto di parlare con una persona durante la chiamata automatica.`, citizenId: r.citizen_id, invitationId: r.id, organizationId: r.organization_id, createdBy: "voice" });
      nota(`${nome} chiede un operatore`);
    }, { from: "outreach", correlationId: corr }),
  );
}

/** Avviso alla farmacia o al medico di famiglia: la persona può essere richiamata da chi conosce. */
async function farmacia(r: Candidata, n: NextContact, corr: string, nome: string) {
  const ce = await withAgent("outreach", (q) =>
    track(q, "outreach", "avvisa_farmacia", { invitationId: r.id }, async () => {
      await assertCanContact(q, { citizenId: r.citizen_id, invitationId: r.id, channel: "farmacia" });
      const row = await q.one<{ id: string }>(
        `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, origin, meta, created_by, summary)
         values ($1,$2,$3,'farmacia','out','consegnato','simulated',$4,'autopilota','Avviso alla farmacia di riferimento') returning id`,
        [r.citizen_id, r.id, r.campaign_id, JSON.stringify({ simulated: true })],
      );
      await q.all("update invitations set last_contact_at = now() where id = $1", [r.id]);
      await emit(q, { type: "outreach.pharmacy", summary: `Aida avvisa la farmacia di ${nome}: SMS e telefono non bastano · simulato`, agents: ["orchestrator", "outreach", "community"], citizenId: r.citizen_id, invitationId: r.id, organizationId: r.organization_id, correlationId: corr, origin: "simulated" });
      return row;
    }, { from: "orchestrator", correlationId: corr }),
  );
  if (ce) accoda({ contactEventId: ce.id, citizenId: r.citizen_id, invitationId: r.id, nome, canale: "farmacia", correlationId: corr, risponde: Math.random() < punteggio(n, "farmacia") * 0.8 });
  nota(`Farmacia avvisata per ${nome}`);
}

/** Esito arrivato dopo qualche secondo: link aperto e appuntamento confermato, oppure silenzio. */
async function esito(x: Seguito) {
  await withAgent("orchestrator", async (q) => {
    const inv = await q.one<Candidata & { status: string }>(
      "select i.id, i.citizen_id, i.campaign_id, i.status, c.organization_id, c.first_name, c.last_name, c.mobile from invitations i join citizens c on c.id = i.citizen_id where i.id = $1",
      [x.invitationId],
    );
    if (!inv) return;
    if (!x.risponde) {
      await q.all("update contact_events set outcome = 'nessuna_risposta' where id = $1 and outcome = 'consegnato'", [x.contactEventId]);
      invalidateGroupStats();
      await emit(q, { type: "outreach.silence", summary: `${x.nome}: nessuna risposta ${x.canale === "sms" ? "all'SMS" : "dopo l'avviso in farmacia"}, Aida riproverà con una pausa`, agents: ["outreach"], citizenId: x.citizenId, invitationId: x.invitationId, organizationId: inv.organization_id, correlationId: x.correlationId, origin: "simulated" });
      return nota(`${x.nome}: nessuna risposta`);
    }
    await q.all("update contact_events set outcome = 'risposto' where id = $1", [x.contactEventId]);
    invalidateGroupStats();
    if (x.canale === "sms") {
      await emit(q, { type: "link.opened", summary: `${x.nome} ha aperto il link dell'SMS · simulato`, agents: ["orchestrator"], actorKind: "citizen", citizenId: x.citizenId, invitationId: x.invitationId, organizationId: inv.organization_id, correlationId: x.correlationId, origin: "simulated" });
      // Dal link si conferma, ma si può anche chiedere un'altra data o dire perché non si viene.
      const tiro = Math.random();
      if (tiro >= 0.7 && tiro < 0.8 && (await spostaDalLink(q, inv.id, x.citizenId, x.correlationId))) {
        await impara(q, x.citizenId, "sms", x.nome, x.correlationId, inv.organization_id);
        return nota(`${x.nome} sceglie un'altra data dal link`);
      }
      if (tiro >= 0.8) {
        const cat = scegli(["orario", "trasporto", "paura", "non_serve"] as const);
        const d = await q.one<{ district: string }>("select district from citizens where id = $1", [x.citizenId]);
        await q.all("insert into barriers (citizen_id, invitation_id, campaign_id, district, category_key, free_text, source) values ($1,$2,$3,$4,$5,null,'link')", [x.citizenId, inv.id, inv.campaign_id, d?.district ?? "Centro", cat]);
        await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'inviato'", [inv.id]);
        await emit(q, { type: "barrier.recorded", summary: `${x.nome} risponde dal link: ${cat === "non_serve" ? "non ne sente il bisogno" : cat === "paura" ? "ha timore dell'esame" : cat === "trasporto" ? "non sa come arrivarci" : "l'orario non va"} · simulato`, agents: ["orchestrator", "insight"], actorKind: "citizen", citizenId: x.citizenId, invitationId: inv.id, organizationId: inv.organization_id, correlationId: x.correlationId, origin: "simulated", payload: { category: cat, via: "link" } });
        return nota(`${x.nome}: motivo dal link`);
      }
    }
    if (await conferma(q, inv, x.canale === "sms" ? "link" : "voce", x.correlationId)) {
      await impara(q, x.citizenId, x.canale, x.nome, x.correlationId, inv.organization_id);
      nota(`${x.nome} conferma ${x.canale === "sms" ? "dal link" : "dopo la farmacia"}`);
    }
  });
}

async function conferma(q: Q, r: { id: string; citizen_id: string }, via: "voce" | "link", corr: string) {
  const a = await q.one<{ id: string; starts_at: string; status: string }>("select id, starts_at, status from appointments where invitation_id = $1 order by created_at desc limit 1", [r.id]);
  if (!a || !["pending", "proposed"].includes(a.status) || new Date(a.starts_at) < new Date()) return false;
  await confirmAppointment(q, a.id, via, { kind: "citizen", id: r.citizen_id }, { from: via === "voce" ? "voice" : "orchestrator", correlationId: corr, origin: "simulated" });
  return true;
}

/** Memory: il canale (e la fascia) che ha funzionato diventano la preferenza della persona. */
async function impara(q: Q, citizenId: string, canale: string, nome: string, corr: string, organizationId: string) {
  const fascia = fasciaOra();
  await q.all(
    "update contact_profiles set preferred_channel = $2, preferred_time_band = coalesce(preferred_time_band, $3), updated_source = 'aida', updated_at = now() where citizen_id = $1",
    [citizenId, canale === "farmacia" ? "farmacia" : canale, fascia],
  );
  await emit(q, {
    type: "outreach.learned",
    summary: `Aida ricorda: ${nome} risponde ${canale === "sms" ? "agli SMS" : canale === "voce" ? "al telefono" : "tramite la farmacia"} ${fascia === "mattina" ? "di mattina" : fascia === "pomeriggio" ? "di pomeriggio" : "dopo le 18"}`,
    agents: ["outreach", "memory"],
    citizenId,
    organizationId,
    correlationId: corr,
    origin: "simulated",
    payload: { channel: canale, band: fascia, label: CHANNEL_LABEL[canale] ?? canale },
  });
}

/** Cascata esaurita: l'invito diventa irraggiungibile e il caso arriva all'operatore con il volontario già proposto. */
async function apriCaso(r: Candidata, n: NextContact, corr: string) {
  await withAgent("orchestrator", async (q) => {
    await q.all("update invitations set status = 'irraggiungibile', updated_at = now() where id = $1", [r.id]);
    const id = await openIntervention(q, {
      kind: "irraggiungibile",
      reason: n.reasons.find((x) => x.includes("giorni")) ?? "Nessuna risposta dopo SMS, chiamate e farmacia: serve qualcuno di persona.",
      citizenId: r.citizen_id,
      invitationId: r.id,
      organizationId: r.organization_id,
      createdBy: "outreach",
    });
    const p = await propostaVolontario(q, r.citizen_id);
    await q.all("update human_interventions set match = $2 where id = $1", [id, JSON.stringify(p)]);
    await emit(q, {
      type: "community.match",
      summary: p.scelto ? `Aida propone ${p.scelto.name} per ${r.first_name} ${r.last_name.charAt(0)}.: ${p.scelto.reasons[0]?.toLowerCase() ?? "disponibile"}` : `Nessun volontario libero per ${r.first_name} ${r.last_name.charAt(0)}.`,
      agents: ["orchestrator", "community"],
      citizenId: r.citizen_id,
      invitationId: r.id,
      organizationId: r.organization_id,
      correlationId: corr,
      payload: { interventionId: id, volunteer: p.scelto?.name ?? null },
    });
  });
  nota(`Caso aperto per ${r.first_name} ${r.last_name.charAt(0)}.`);
}

// ───────────── Il resto della rete ─────────────

/** Una delle attività di contorno, in ordine casuale: la prima che trova qualcosa da fare. */
async function rete() {
  // Cambiare data è più raro di un promemoria: ha un peso minore.
  const attivita: [() => Promise<boolean>, number][] = [[promemoria, 1], [presenza, 1], [volontarioChiude, 1], [cambioData, 0.15]];
  for (const [f, peso] of attivita.sort(() => Math.random() - 0.5)) if (Math.random() < peso && (await f())) return;
}

/** La persona apre il link e sceglie un'altra data (stesso programma, vicino a casa). */
async function spostaDalLink(q: Q, invitationId: string, citizenId: string, corr: string) {
  const a = await q.one<{ id: string; program: string; district: string; starts_at: string; organization_id: string }>(
    `select a.id, pc.program, c.district, a.starts_at, a.organization_id
     from appointments a join invitations i on i.id = a.invitation_id join prevention_campaigns pc on pc.id = i.campaign_id join citizens c on c.id = a.citizen_id
     where a.invitation_id = $1 and a.status in ('pending', 'proposed', 'confirmed') and a.starts_at > now() and a.rescheduled_from is null
     order by a.created_at desc limit 1`,
    [invitationId],
  );
  if (!a) return false;
  const slot = await q.one<{ id: string }>(
    `select sl.id from slots sl join sites s on s.id = sl.site_id
     where sl.program = $1 and sl.status = 'free' and s.organization_id = $4
       and sl.starts_at between now() + interval '2 days' and now() + interval '35 days'
       and abs(extract(epoch from sl.starts_at - $3::timestamptz)) > 86400
     order by (s.district = $2) desc, random() limit 1`,
    [a.program, a.district, a.starts_at, a.organization_id],
  );
  if (!slot) return false;
  await rescheduleAppointment(q, a.id, slot.id, "link", { kind: "citizen", id: citizenId }, { from: "orchestrator", correlationId: corr, origin: "simulated" });
  return true;
}

/** Una persona che aveva già l'appuntamento riapre il link e cambia data da sola. */
async function cambioData() {
  return withAgent("orchestrator", async (q) => {
    const r = await q.one<{ invitation_id: string; citizen_id: string; first_name: string; last_name: string; organization_id: string }>(
      `select a.invitation_id, a.citizen_id, c.first_name, c.last_name, a.organization_id
       from appointments a join citizens c on c.id = a.citizen_id join invitations i on i.id = a.invitation_id join prevention_campaigns pc on pc.id = i.campaign_id
       where pc.status = 'active' and a.status in ('pending', 'confirmed') and a.rescheduled_from is null and a.starts_at > now() + interval '1 day'
         and c.demo_key is null and not exists (select 1 from app_users u where u.citizen_id = c.id)
       order by random() limit 1`,
    );
    if (!r) return false;
    const corr = newCorrelation();
    const nome = `${r.first_name} ${r.last_name.charAt(0)}.`;
    await emit(q, { type: "link.opened", summary: `${nome} riapre il link dell'invito · simulato`, agents: ["orchestrator"], actorKind: "citizen", citizenId: r.citizen_id, invitationId: r.invitation_id, organizationId: r.organization_id, correlationId: corr, origin: "simulated" });
    if (!(await spostaDalLink(q, r.invitation_id, r.citizen_id, corr))) return false;
    nota(`${nome} cambia data dal link`);
    return true;
  });
}

/** Promemoria SMS per chi ha un appuntamento nei prossimi giorni: passa dal Guardian come ogni contatto. */
async function promemoria() {
  return withAgent("orchestrator", async (q) => {
    const a = await q.one<{ id: string; citizen_id: string; invitation_id: string | null; campaign_id: string | null; organization_id: string; first_name: string; last_name: string; title: string; starts_at: string }>(
      `select a.id, a.citizen_id, a.invitation_id, i.campaign_id, a.organization_id, c.first_name, c.last_name, a.title, a.starts_at
       from appointments a join citizens c on c.id = a.citizen_id left join invitations i on i.id = a.invitation_id
       left join contact_profiles p on p.citizen_id = c.id
       where a.status in ('confirmed', 'rescheduled') and a.reminder_sent_at is null
         and a.starts_at between now() + interval '2 hours' and now() + interval '5 days'
         and c.demo_key is null and c.mobile is not null and coalesce(p.do_not_contact, false) = false
         and not exists (select 1 from app_users u where u.citizen_id = c.id)
         and not exists (select 1 from contact_events e where e.citizen_id = c.id and e.direction = 'out' and e.outcome <> 'bloccato' and e.occurred_at >= date_trunc('day', now()))
         and (select count(*) from contact_events e where e.citizen_id = c.id and e.direction = 'out' and e.channel in ('sms', 'voce', 'farmacia', 'medico', 'volontario')
              and e.outcome <> 'bloccato' and e.occurred_at >= now() - interval '7 days') < coalesce(p.max_contacts_per_week, 3)
       order by random() limit 1`,
    );
    if (!a) return false;
    const corr = newCorrelation();
    const nome = `${a.first_name} ${a.last_name.charAt(0)}.`;
    await track(q, "scheduling", "promemoria_sms", { apptId: a.id }, async () => {
      await assertCanContact(q, { citizenId: a.citizen_id, invitationId: a.invitation_id, channel: "sms" });
      await q.all(
        `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, origin, meta, created_by, summary)
         values ($1,$2,$3,'sms','out','consegnato','simulated',$4,'autopilota','Promemoria dell''appuntamento')`,
        [a.citizen_id, a.invitation_id, a.campaign_id, JSON.stringify({ simulated: true, kind: "promemoria" })],
      );
      await q.all("update appointments set reminder_sent_at = now() where id = $1", [a.id]);
      await emit(q, {
        type: "appointment.reminder",
        summary: `Promemoria SMS a ${nome}: ${a.title.toLowerCase()} ${dayShort(a.starts_at)} alle ${timeShort(a.starts_at)} · simulato`,
        agents: ["scheduling", "outreach"],
        citizenId: a.citizen_id,
        invitationId: a.invitation_id,
        organizationId: a.organization_id,
        correlationId: corr,
        origin: "simulated",
        payload: { appointmentId: a.id, canale: "sms" },
      });
    }, { from: "orchestrator", correlationId: corr });
    nota(`Promemoria a ${nome}`);
    return true;
  });
}

/** Il gestionale dell'ente segna chi si è presentata a un appuntamento già passato. */
async function presenza() {
  return withAgent("orchestrator", async (q) => {
    const a = await q.one<{ id: string; first_name: string; last_name: string }>(
      `select a.id, c.first_name, c.last_name from appointments a join citizens c on c.id = a.citizen_id
       where a.status in ('confirmed', 'rescheduled') and a.starts_at between now() - interval '3 days' and now() - interval '20 minutes' and c.demo_key is null
       order by a.starts_at limit 1`,
    );
    if (!a) return false;
    await completeAppointment(q, a.id, { kind: "system", label: "Gestionale dell'ente" }, { origin: "simulated" });
    nota(`${a.first_name} ${a.last_name.charAt(0)}. presente all'appuntamento`);
    return true;
  });
}

/** Un volontario chiude un caso che l'operatore gli ha affidato da qualche minuto. */
async function volontarioChiude() {
  return withAgent("community", async (q) => {
    const h = await q.one<{ id: string; citizen_id: string; invitation_id: string | null; organization_id: string | null; association_id: string | null; assigned_to: string | null; first_name: string; last_name: string }>(
      `select h.id, h.citizen_id, h.invitation_id, h.organization_id, h.association_id, h.assigned_to, c.first_name, c.last_name
       from human_interventions h join citizens c on c.id = h.citizen_id
       where h.status = 'in_progress' and h.volunteer_id is not null and c.demo_key is null and h.created_at < now() - interval '3 minutes'
       order by random() limit 1`,
    );
    if (!h) return false;
    const nome = `${h.first_name} ${h.last_name.charAt(0)}.`;
    const esito = scegli(["Raggiunta a casa: verrà all'appuntamento", "Raggiunta di persona: recapito aggiornato", "Accompagnata all'appuntamento"]);
    await q.all("update human_interventions set status = 'done', resolved_at = now(), resolution = $2 where id = $1", [h.id, esito]);
    if (h.invitation_id) await q.all("update invitations set status = 'raggiunta', updated_at = now() where id = $1 and status = 'irraggiungibile'", [h.invitation_id]);
    await emit(q, {
      type: "intervention.resolved",
      summary: `${h.assigned_to ?? "Il volontario"} chiude il caso di ${nome}: ${esito.charAt(0).toLowerCase()}${esito.slice(1)} · simulato`,
      agents: ["community", "orchestrator"],
      actorKind: "association",
      citizenId: h.citizen_id,
      organizationId: h.organization_id,
      associationId: h.association_id,
      origin: "simulated",
      payload: { interventionId: h.id },
    });
    nota(`${h.assigned_to ?? "Un volontario"} chiude il caso di ${nome}`);
    return true;
  });
}

/**
 * Le persone da contattare oggi sono finite: il gestionale dell'ente passa ad Aida un nuovo lotto di inviti
 * (lettere partite qualche giorno fa, appuntamento già proposto). Persone sintetiche, con un tetto giornaliero.
 */
async function nuoviInviti() {
  const s = stato();
  const l = (s.lotti ??= { ultimo: 0 });
  if (Date.now() - l.ultimo < PAUSA_LOTTI_MS) return;
  l.ultimo = Date.now();
  const creati = await withAgent("orchestrator", async (q) => {
    const camp = await q.one<{ id: string; name: string; program: "mammografia" | "cervicale"; organization_id: string }>(
      "select id, name, program, organization_id from prevention_campaigns where status = 'active' and program in ('mammografia', 'cervicale') order by random() limit 1",
    );
    if (!camp) return 0;
    const anno = romeParts(new Date()).y;
    const tel = (cell: boolean) => `+39 000 ${cell ? "3" : "0"}${10 + Math.floor(Math.random() * 90)} ${1000 + Math.floor(Math.random() * 9000)}`;
    let n = 0;
    const postoLibero = (distretto: string) =>
      q.one<{ id: string; site_id: string; starts_at: string; duration_min: number }>(
        `select sl.id, sl.site_id, sl.starts_at, sl.duration_min from slots sl join sites s on s.id = sl.site_id
         where sl.program = $1 and sl.status = 'free' and s.organization_id = $2 and sl.starts_at between now() + interval '3 days' and now() + interval '35 days'
         order by (s.district = $3) desc, random() limit 1`,
        [camp.program, camp.organization_id, distretto],
      );
    for (let i = 0; i < LOTTO; i++) {
      const distretto = scegli(["Centro", "Centro", "Periferia Est", "Colline", "Litorale"]);
      // Agende piene: l'ente apre una nuova mattina di posti, così gli inviti non si fermano mai.
      const slot = (await postoLibero(distretto)) ?? ((await apriAgenda(q, camp.program, camp.organization_id, distretto)) ? await postoLibero(distretto) : null);
      if (!slot) break;
      const eta = camp.program === "mammografia" ? 50 + Math.floor(Math.random() * 20) : 25 + Math.floor(Math.random() * 40);
      const soloFisso = Math.random() < (eta >= 65 ? 0.35 : 0.12);
      const c = await q.one<{ id: string }>(
        `insert into citizens (organization_id, first_name, last_name, sex, birth_year, district, landline, mobile, language, gp_name, pharmacy)
         values ($1,$2,$3,'F',$4,$5,$6,$7,'it',$8,$9) returning id`,
        [camp.organization_id, scegli(F_NAMES), scegli(SURNAMES), anno - eta, distretto, soloFisso || Math.random() < 0.4 ? tel(false) : null, soloFisso ? null : tel(true), scegli(GP), scegli(PHARMACIES)],
      );
      await q.all("insert into contact_profiles (citizen_id, updated_source) values ($1, 'import')", [c!.id]);
      const inv = await q.one<{ id: string }>(
        "insert into invitations (campaign_id, citizen_id, status, letter_status, link_code, link_expires_at, invited_at) values ($1,$2,'inviato','inviata',$3, now() + interval '45 days', now() - interval '3 days') returning id",
        [camp.id, c!.id, linkCode()],
      );
      const preso = await q.all("update slots set status = 'taken' where id = $1 and status = 'free' returning id", [slot.id]);
      if (preso.length) {
        await q.all(
          `insert into appointments (citizen_id, invitation_id, organization_id, site_id, slot_id, title, kind, starts_at, duration_min, status, admin_notes)
           values ($1,$2,$3,$4,$5,$6,'screening',$7,$8,'pending','Porta la tessera sanitaria e la lettera di invito, se l''hai.')`,
          [c!.id, inv!.id, camp.organization_id, slot.site_id, slot.id, camp.program === "mammografia" ? "Mammografia di screening" : "Screening cervicale", slot.starts_at, slot.duration_min],
        );
      }
      await q.all(
        `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, origin, meta, created_by, summary, occurred_at)
         values ($1,$2,$3,'lettera','out','consegnato','synthetic','{}','orchestrator','Lettera di invito con appuntamento.', now() - interval '3 days')`,
        [c!.id, inv!.id, camp.id],
      );
      n++;
    }
    if (n) {
      invalidateGroupStats();
      await emit(q, {
        type: "campaign.import",
        summary: `Il gestionale dell'ente passa ad Aida ${n} nuovi inviti per «${camp.name}» · persone sintetiche`,
        agents: ["orchestrator", "outreach"],
        actorKind: "system",
        organizationId: camp.organization_id,
        origin: "simulated",
        payload: { fonte: "gestionale", creati: n },
      });
    }
    return n;
  });
  if (creati) {
    nota(`${creati} nuovi inviti dal gestionale`);
  }
}

/** Una nuova mattina di posti (9:00–13:00, uno ogni 20 minuti) in una sede dell'ente, tra 4 e 30 giorni da oggi. */
async function apriAgenda(q: Q, program: string, organizationId: string, distretto: string) {
  const sede = await q.one<{ id: string }>("select id from sites where organization_id = $1 order by (district = $2) desc, random() limit 1", [organizationId, distretto]);
  if (!sede) return 0;
  const p = romeParts(new Date(Date.now() + (4 + Math.floor(Math.random() * 27)) * 86_400_000));
  const inizi = Array.from({ length: 12 }, (_, i) => romeDate(p.y, p.m, p.d, 9 + Math.floor(i / 3), (i % 3) * 20).toISOString());
  const creati = await q.all(
    `insert into slots (site_id, program, starts_at, duration_min)
     select $1, $2, t::timestamptz, 20 from unnest($3::text[]) t
     where not exists (select 1 from slots x where x.site_id = $1 and x.program = $2 and x.starts_at = t::timestamptz)
     returning id`,
    [sede.id, program, inizi],
  );
  // I posti appartengono all'evento della sede per quell'esame (quello che i cittadini vedono sulla mappa):
  // si agganciano e, se cadono oltre il suo periodo, l'evento si allunga.
  if (creati.length) {
    const ev = await q.one<{ id: string }>(
      `select id from prevention_events where site_id = $1 and topic = $2 and participation = 'posto' and status <> 'cancelled'
       order by (status = 'published') desc, created_at limit 1`,
      [sede.id, program],
    );
    if (ev) {
      await q.all("update slots set event_id = $1 where id = any($2::uuid[])", [ev.id, creati.map((r) => (r as { id: string }).id)]);
      await q.all(
        `update prevention_events set ends_at = greatest(ends_at, (select max(starts_at + make_interval(mins => duration_min)) from slots where event_id = $1)), updated_at = now() where id = $1`,
        [ev.id],
      );
    }
  }
  return creati.length;
}

/** Un battito a comando (prove automatiche e script di verifica). */
export const unBattito = () => battito(true);

// Sviluppo: dopo un ricaricamento del modulo il battito già acceso riparte con il codice nuovo.
{
  const s = g.__aidaAutopilota;
  if (s?.timer) {
    clearInterval(s.timer);
    s.timer = null;
    avviaAutopilota();
  }
}
