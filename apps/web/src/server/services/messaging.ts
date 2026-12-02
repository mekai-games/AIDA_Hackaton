import "server-only";
import type { SessionUser } from "../auth";
import type { Q } from "../db";
import { notFound } from "../errors";
import { emit, track } from "../events";
import { assertCanContact, channelModeFor } from "../guardian";
import type { AgentKey } from "../agents/registry";
import { dayShort, timeShort } from "../util";
import { confirmLink, delegateLink } from "./scheduling";
import { invalidateGroupStats } from "./outreach";

/**
 * SMS. Nel prototipo nessun fornitore è configurato: ogni messaggio è SIMULATO, salvato nella
 * casella "SMS inviati" e marcato come tale. Testi ≤160 caratteri, nessun esame nominato al delegato.
 */
export type SmsKind = "invito" | "conferma" | "delegato" | "promemoria";

export async function sendInvitationSms(q: Q, invitationId: string, actor: SessionUser | null, opts: { override?: string; from?: AgentKey; correlationId?: string | null } = {}) {
  return track(q, "outreach", "invia_sms", { invitationId }, async () => {
    // left join: chi è appena stato invitato (o importato da CSV) non ha ancora un appuntamento, e l'SMS gli chiede di sceglierlo.
    const r = await q.one<{ citizen_id: string; first_name: string; last_name: string; mobile: string | null; link_code: string; starts_at: string | null; site_name: string | null; campaign_id: string; organization_id: string; status: string; demo_key: string | null }>(
      `select i.citizen_id, c.first_name, c.last_name, c.mobile, i.link_code, a.starts_at, s.name as site_name, i.campaign_id, c.organization_id, i.status, c.demo_key
       from invitations i join citizens c on c.id = i.citizen_id
       left join appointments a on a.invitation_id = i.id left join sites s on s.id = a.site_id
       where i.id = $1 order by a.created_at desc nulls last limit 1`,
      [invitationId],
    );
    if (!r) throw notFound("Invito");
    if (!r.mobile) {
      return { sent: false, reason: "La persona non ha un cellulare: usa la chiamata vocale." };
    }
    await assertCanContact(q, { citizenId: r.citizen_id, invitationId, channel: "sms", override: opts.override && actor ? { reason: opts.override, actor } : null });
    const link = confirmLink(r.link_code);
    const text = r.starts_at
      ? `ASL Demo: ${r.first_name}, il suo screening gratuito è il ${dayShort(r.starts_at)} ore ${timeShort(r.starts_at)}, ${r.site_name}. Confermi o cambi data qui: ${link}`
      : `ASL Demo: ${r.first_name}, è invitata allo screening gratuito. Scelga data e luogo qui: ${link}`;
    return deliver(q, {
      citizenId: r.citizen_id,
      invitationId,
      campaignId: r.campaign_id,
      organizationId: r.organization_id,
      toPhone: r.mobile,
      toLabel: `${r.first_name} ${r.last_name}`,
      body: text,
      link,
      kind: "invito",
      origin: r.demo_key ? "real" : "simulated",
      from: opts.from,
      correlationId: opts.correlationId,
      actorId: actor?.id ?? null,
    });
  }, { from: opts.from ?? "orchestrator", correlationId: opts.correlationId });
}

export async function sendDelegateSms(q: Q, a: { citizenId: string; invitationId: string | null; delegateName: string; delegatePhone: string; linkCode: string; organizationId: string; correlationId?: string | null }) {
  const c = await q.one<{ first_name: string; last_name: string }>("select first_name, last_name from citizens where id = $1", [a.citizenId]);
  const link = delegateLink(a.linkCode);
  const body = `ASL Demo: ${c?.first_name} ${c?.last_name} l'ha indicata per aiutarla con un appuntamento di prevenzione. Dettagli: ${link}`;
  return deliver(q, {
    citizenId: a.citizenId,
    invitationId: a.invitationId,
    campaignId: null,
    organizationId: a.organizationId,
    toPhone: a.delegatePhone,
    toLabel: `${a.delegateName} (delegato)`,
    body,
    link,
    kind: "delegato",
    origin: "real",
    from: "voice",
    correlationId: a.correlationId,
    actorId: null,
  });
}

export async function sendConfirmationSms(q: Q, a: { citizenId: string; invitationId: string | null; organizationId: string; label: string; address: string; correlationId?: string | null }) {
  const c = await q.one<{ mobile: string | null; first_name: string; last_name: string }>("select mobile, first_name, last_name from citizens where id = $1", [a.citizenId]);
  if (!c?.mobile) return { sent: false, reason: "Nessun cellulare: conferma solo a voce." };
  const body = `ASL Demo: appuntamento confermato ${a.label}, ${a.address}. Porti la tessera sanitaria.`.slice(0, 200);
  return deliver(q, { citizenId: a.citizenId, invitationId: a.invitationId, campaignId: null, organizationId: a.organizationId, toPhone: c.mobile, toLabel: `${c.first_name} ${c.last_name}`, body, link: null, kind: "conferma", origin: "real", from: "scheduling", correlationId: a.correlationId, actorId: null });
}

async function deliver(
  q: Q,
  m: { citizenId: string; invitationId: string | null; campaignId: string | null; organizationId: string; toPhone: string; toLabel: string; body: string; link: string | null; kind: SmsKind; origin: "real" | "simulated"; from?: AgentKey; correlationId?: string | null; actorId: string | null },
) {
  const mode = channelModeFor(m.toPhone);
  // Canale reale non configurato nel prototipo: l'invio è simulato e dichiarato come tale.
  const status = mode.mode === "real" ? "inviato" : "simulato_inviato";
  const msg = await q.one<{ id: string }>(
    "insert into outbound_messages (to_phone, to_label, citizen_id, invitation_id, body, link, status) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [m.toPhone, m.toLabel, m.citizenId, m.invitationId, m.body, m.link, status],
  );
  if (m.kind === "invito" || m.kind === "promemoria") {
    await q.all(
      `insert into contact_events (citizen_id, invitation_id, campaign_id, channel, direction, outcome, origin, meta, created_by, summary)
       values ($1,$2,$3,'sms','out','consegnato',$4,$5,'outreach',$6)`,
      [m.citizenId, m.invitationId, m.campaignId, m.origin === "real" ? "demo" : "simulated", JSON.stringify({ hour: new Date().getHours(), messageId: msg!.id, simulated: status !== "inviato" }), `SMS ${m.kind} ${status === "inviato" ? "inviato" : "simulato"}`],
    );
    if (m.invitationId) await q.all("update invitations set last_contact_at = now() where id = $1", [m.invitationId]);
    invalidateGroupStats();
  }
  await emit(q, {
    type: "sms.sent",
    summary: `SMS ${m.kind} a ${m.toLabel}${status === "simulato_inviato" ? " · simulato, nessun invio reale" : ""}`,
    agents: [m.from ?? "orchestrator", "guardian", "outreach"].filter((x, i, a) => a.indexOf(x) === i) as AgentKey[],
    actorKind: m.actorId ? "operator" : "agent",
    actorId: m.actorId,
    citizenId: m.citizenId,
    invitationId: m.invitationId,
    organizationId: m.organizationId,
    correlationId: m.correlationId,
    origin: m.origin,
    payload: { messageId: msg!.id, kind: m.kind, body: m.body, to: m.toLabel, simulated: status !== "inviato", link: m.link },
  });
  return { sent: true, simulated: status !== "inviato", messageId: msg!.id, body: m.body, link: m.link };
}
