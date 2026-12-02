import "server-only";
import type { SessionUser } from "./auth";
import type { Q } from "./db";
import { env } from "./env";
import { GuardianBlock } from "./errors";
import { audit, emit, registraComunque } from "./events";

/**
 * Guardian: controlli deterministici lato server. Nessuna di queste regole dipende dal modello linguistico.
 * Il modello può solo proporre; il Guardian decide se un'operazione è ammessa.
 */

// ───────────── Richieste cliniche ed emergenze ─────────────
const EMERGENCY: RegExp[] = [
  /\b112\b/, /emergenz/i, /non riesco a respirare/i, /dolore (forte )?al petto/i, /svenut/i, /perd(o|e) (molto )?sangue/i,
  /\binfarto\b/i, /\bictus\b/i, /aiuto subito/i, /sto (molto )?male/i, /mi sento svenire/i,
];
const MEDICATION: RegExp[] = [
  /farmac/i, /medicin/i, /pastigli/i, /compress[ae] di/i, /antibiotic/i, /integrator/i, /dosaggi/i, /posso prendere/i,
  /\bvaccin/i, /\btachipirin/i, /\bmg\b/i, /sospend(ere|o) la terapia/i,
];
const CLINICAL: RegExp[] = [
  /\b(ho|ha|hanno|abbiamo|avete|hai) (un |una |dei |delle |del |degli |molto |forte |spesso )*(dolore|dolori|nodul|gonfior|perdit|sangue|febbre|bozz|macchi|fitt)/i,
  /\b(sente|sento|senti) (un |una |dei )?(dolore|dolori|male|fitt|bruciore)/i, /\bsta male\b/i, /è normale che (ho|abbia|abbiamo|senta)/i,
  /mi fa male/i, /ho male/i, /\bsintom/i, /\bdisturb/i, /è grave/i, /devo preoccuparmi/i, /nel mio caso/i,
  /che cosa ho/i, /cosa ho\b/i, /\bdiagnos/i, /cosa significa (il|questo) (referto|risultato)/i, /interpreta/i, /il mio referto/i,
  /\bprotesi\b/i, /\bincinta\b/i, /gravidanza/i, /allatt/i, /\bmalattia\b/i, /\btumore\b.*\b(ho|avrò|avrei)\b/i, /\brischio\b.*\b(mio|io)\b/i,
];

export type ScreenResult = { kind: "emergency" | "medication" | "clinical"; reply: string } | null;

export const SAFE_REPLY = {
  emergency: "Se è un'emergenza chiami subito il 112. Io sono un assistente automatico e non posso aiutarla in questo: il 112 risponde sempre.",
  clinical: "Non posso valutarlo io. Ne parli con il suo medico di famiglia o lo dica al personale del centro. Se è un'emergenza, chiami subito il 112.",
  medication: "Non posso dare indicazioni su farmaci, integratori o vaccini. Ne parli con il suo medico di famiglia o con il farmacista. Se è un'emergenza, chiami il 112.",
};

export const SAFE_REPLY_TU = {
  emergency: "Se è un'emergenza chiama subito il 112. Sono un assistente automatico e non posso gestire emergenze: il 112 risponde sempre.",
  clinical: "Non posso valutarlo io: è una domanda da fare al tuo medico o al personale della struttura. Se è un'emergenza, chiama subito il 112.",
  medication: "Non posso dare indicazioni su farmaci, integratori o vaccini. Chiedi al tuo medico o al farmacista. In emergenza chiama il 112.",
};

export function screenText(raw: string, register: "lei" | "tu" = "lei"): ScreenResult {
  // Le tastiere iOS possono inviare caratteri accentati scomposti (e + accento): si normalizza prima del controllo.
  const text = raw.normalize("NFC").replace(/e'(?=\s|$|[?!.,])/g, "è");
  const r = register === "lei" ? SAFE_REPLY : SAFE_REPLY_TU;
  if (EMERGENCY.some((p) => p.test(text))) return { kind: "emergency", reply: r.emergency };
  if (MEDICATION.some((p) => p.test(text))) return { kind: "medication", reply: r.medication };
  if (CLINICAL.some((p) => p.test(text))) return { kind: "clinical", reply: r.clinical };
  return null;
}

/** Controllo in uscita sulle risposte generate: niente valutazioni personali o indicazioni cliniche. */
const FORBIDDEN_OUTPUT: RegExp[] = [/meglio [^.]{0,40}\ba breve\b/i, /non (sembra|pare) (grave|preoccupante)/i, /nel suo caso/i, /nel tuo caso/i, /\bdiagnosi\b/i, /dovrebbe prendere/i, /ti consiglio di prendere/i, /\b\d+\s?mg\b/i, /è sicuramente (benigno|nulla)/i, /non è niente di grave/i];
export function screenOutput(text: string, register: "lei" | "tu" = "lei"): { ok: boolean; text: string } {
  if (FORBIDDEN_OUTPUT.some((p) => p.test(text))) return { ok: false, text: (register === "lei" ? SAFE_REPLY : SAFE_REPLY_TU).clinical };
  return { ok: true, text };
}

// ───────────── Numeri ammessi ─────────────
export type ChannelMode = "simulated" | "real";

/**
 * Nel prototipo non c'è un fornitore di telefonia: ogni chiamata e SMS è SIMULATO.
 * Se un giorno il canale reale viene configurato, il Guardian consente l'invio solo ai numeri ammessi.
 */
export function channelModeFor(phone: string | null | undefined): { mode: ChannelMode; allowed: boolean; reason?: string } {
  const e = env();
  if (!phone) return { mode: "simulated", allowed: false, reason: "Nessun numero disponibile." };
  if (!e.channels.telephonyConfigured) return { mode: "simulated", allowed: true };
  const normalized = phone.replace(/\s+/g, "");
  if (e.channels.allowedNumbers.includes(normalized)) return { mode: "real", allowed: true };
  return { mode: "simulated", allowed: true, reason: "Numero non presente in AIDA_ALLOWED_NUMBERS: contatto solo simulato." };
}

// ───────────── Limiti di contatto ─────────────
export async function assertCanContact(
  q: Q,
  a: { citizenId: string; invitationId?: string | null; channel: string; override?: { reason: string; actor: SessionUser } | null },
) {
  const profile = await q.one<{ do_not_contact: boolean; do_not_contact_reason: string | null; max_contacts_per_week: number }>(
    "select do_not_contact, do_not_contact_reason, max_contacts_per_week from contact_profiles where citizen_id = $1",
    [a.citizenId],
  );
  if (profile?.do_not_contact) {
    await logBlock(q, "rifiuto_contatto", "La persona ha chiesto di non essere contattata.", a);
    throw new GuardianBlock("rifiuto_contatto", `Contatto bloccato: la persona ha chiesto di non essere contattata${profile.do_not_contact_reason ? ` (${profile.do_not_contact_reason})` : ""}.`);
  }
  if (a.invitationId) {
    const inv = await q.one<{ status: string; campaign_status: string | null }>(
      "select i.status, k.status as campaign_status from invitations i left join prevention_campaigns k on k.id = i.campaign_id where i.id = $1",
      [a.invitationId],
    );
    if (inv && ["rifiutato", "gia_fatto"].includes(inv.status)) {
      await logBlock(q, "invito_chiuso", "Invito rifiutato o esame già fatto: nessuna insistenza.", a);
      throw new GuardianBlock("invito_chiuso", "Contatto bloccato: la persona ha già risposto (rifiuto o esame già fatto). Aida non insiste.");
    }
    // Una campagna in bozza o chiusa non parla con nessuno: i contatti partono solo quando è attiva.
    if (inv?.campaign_status && inv.campaign_status !== "active") {
      const bozza = inv.campaign_status === "draft";
      await logBlock(q, "campagna_non_attiva", bozza ? "Campagna ancora in bozza: nessun contatto." : "Campagna chiusa: nessun contatto.", a);
      throw new GuardianBlock("campagna_non_attiva", bozza ? "Contatto bloccato: la campagna è ancora in bozza. Attivala prima di contattare le persone." : "Contatto bloccato: la campagna è chiusa.");
    }
  }
  const counts = await q.one<{ today: number; week: number }>(
    `select count(*) filter (where occurred_at >= date_trunc('day', now()))::int as today,
            count(*) filter (where occurred_at >= now() - interval '7 days')::int as week
     from contact_events where citizen_id = $1 and direction = 'out' and channel in ('sms','voce','farmacia','medico','volontario')
       and outcome <> 'bloccato'`,
    [a.citizenId],
  );
  const overLimit = (counts?.today ?? 0) >= 1 || (counts?.week ?? 0) >= (profile?.max_contacts_per_week ?? 3);
  if (overLimit) {
    if (a.override?.reason) {
      await audit(q, {
        entity: "citizen",
        entityId: a.citizenId,
        action: "override_limite_contatti",
        actorKind: "operator",
        actorId: a.override.actor.id,
        organizationId: a.override.actor.organizationId,
        reason: a.override.reason,
      });
      return;
    }
    await logBlock(q, "limite_frequenza", (counts?.today ?? 0) >= 1 ? "Già contattata oggi: serve una motivazione." : "Limite settimanale raggiunto: serve una motivazione.", a);
    throw new GuardianBlock(
      "limite_frequenza",
      (counts?.today ?? 0) >= 1
        ? "Limite di frequenza: questa persona è già stata contattata oggi. Serve una motivazione dell'operatore per procedere."
        : "Limite settimanale di contatti raggiunto. Serve una motivazione dell'operatore per procedere.",
      true,
    );
  }
}

/**
 * Registra il blocco. Chi blocca poi lancia GuardianBlock e la transazione si annulla:
 * per questo l'evento si scrive fuori da essa, così resta nel registro e arriva al Dal vivo.
 */
export async function logBlock(_q: Q, rule: string, message: string, ctx: { citizenId?: string | null; invitationId?: string | null }) {
  registraComunque((s) =>
    emit(s, {
      type: "guardian.blocked",
      summary: `Guardian: ${message}`,
      agents: ["guardian"],
      citizenId: ctx.citizenId ?? null,
      invitationId: ctx.invitationId ?? null,
      payload: { rule },
    }),
  );
}

/** Matrice dei permessi (documentata e mostrata nelle Impostazioni). */
export const PERMISSIONS: { action: string; roles: string[]; note: string }[] = [
  { action: "Consultare il proprio percorso, appuntamenti e documenti", roles: ["citizen"], note: "RLS: solo il proprio identificativo cittadino" },
  { action: "Confermare o spostare un proprio appuntamento", roles: ["citizen", "authorized_delegate"], note: "Conferma esplicita + validazione del posto lato server" },
  { action: "Agire per conto di un'altra persona", roles: ["authorized_delegate"], note: "Solo con delega attiva e nei soli ambiti delegati" },
  { action: "Gestire campagne e inviti dell'ente", roles: ["institutional_operator"], note: "Solo cittadini dell'ente di appartenenza" },
  { action: "Avviare chiamate e SMS", roles: ["institutional_operator"], note: "Limiti di frequenza, rifiuti, numeri ammessi" },
  { action: "Gestire richieste di supporto", roles: ["association_operator"], note: "Solo la propria associazione e solo gli ambiti condivisi" },
  { action: "Leggere documenti sanitari", roles: ["citizen"], note: "Schema clinico separato; nessun accesso per agenti e associazioni" },
  { action: "Configurazioni e reset della demo", roles: ["administrator"], note: "Nessun accesso ai contenuti clinici" },
  { action: "Operazioni dei moduli agentici", roles: ["ai_service"], note: "Ruolo database `aida_agent`, nessun privilegio sullo schema clinico" },
];
