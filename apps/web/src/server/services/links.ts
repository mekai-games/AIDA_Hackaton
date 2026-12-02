import "server-only";
import { withAgent } from "../db";
import { conflict, notFound } from "../errors";
import { emit } from "../events";
import { dayLong, PROGRAM_LABEL, timeShort } from "../util";
import { confirmAppointment, findAlternatives, loadAppointment, rescheduleAppointment } from "./scheduling";

/**
 * Pagine senza login raggiunte dai link degli SMS. Il codice è lungo, casuale, non contiene dati personali
 * e scade dopo l'appuntamento. Le operazioni sono eseguite dallo Scheduling Agent con validazione lato server.
 */
type Kind = "invitee" | "delegate";

async function resolve(code: string, kind: Kind) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) throw notFound("Link");
  return withAgent("scheduling", async (q) => {
    const row =
      kind === "invitee"
        ? await q.one<{ invitation_id: string; citizen_id: string; expires: string | null; first_name: string; program: string; status: string }>(
            "select i.id as invitation_id, i.citizen_id, i.link_expires_at as expires, c.first_name, pc.program, i.status from invitations i join citizens c on c.id = i.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id where i.link_code = $1",
            [code],
          )
        : await q.one<{ invitation_id: string; citizen_id: string; expires: string | null; first_name: string; program: string; status: string; delegate_name: string; scopes: string[]; delegate_status: string }>(
            `select i.id as invitation_id, d.citizen_id, i.link_expires_at as expires, c.first_name || ' ' || c.last_name as first_name, pc.program, i.status, d.name as delegate_name, d.scopes, d.status as delegate_status
             from authorized_delegates d join citizens c on c.id = d.citizen_id
             join invitations i on i.citizen_id = d.citizen_id join prevention_campaigns pc on pc.id = i.campaign_id and pc.status = 'active'
             where d.link_code = $1 order by i.invited_at desc limit 1`,
            [code],
          );
    if (!row) throw notFound("Link");
    if ("delegate_status" in row && row.delegate_status !== "active") throw notFound("Link");
    if (row.expires && new Date(row.expires) < new Date()) throw conflict("Questo link è scaduto.");
    const a = await q.one<{ id: string }>("select id from appointments where invitation_id = $1 order by created_at desc limit 1", [row.invitation_id]);
    if (!a) throw notFound("Appuntamento");
    const appt = await loadAppointment(q, a.id);
    return { row, appt };
  });
}

export async function linkView(code: string, kind: Kind) {
  const { row, appt } = await resolve(code, kind);
  await withAgent("orchestrator", async (q) => {
    const recent = await q.one("select id from contact_events where invitation_id = $1 and channel = 'link' and occurred_at > now() - interval '10 minutes'", [row.invitation_id]);
    if (!recent) {
      await q.all("insert into contact_events (citizen_id, invitation_id, channel, direction, outcome, origin, created_by, summary) values ($1,$2,'link','in','letto','demo','link',$3)", [row.citizen_id, row.invitation_id, kind === "invitee" ? "Link di conferma aperto" : "Link del delegato aperto"]);
      await emit(q, { type: "link.opened", summary: kind === "invitee" ? "Link di conferma aperto dalla persona invitata" : "Link aperto dal delegato", agents: ["orchestrator"], actorKind: kind === "invitee" ? "citizen" : "delegate", citizenId: row.citizen_id, invitationId: row.invitation_id });
    }
  });
  const canManage = kind === "invitee" || (("scopes" in row && (row.scopes as string[]).includes("appuntamenti_gestire")) as boolean);
  const future = new Date(appt.starts_at) > new Date();
  return {
    kind,
    name: row.first_name,
    delegateName: "delegate_name" in row ? row.delegate_name : null,
    program: PROGRAM_LABEL[row.program] ?? row.program,
    status: appt.status,
    invitationStatus: row.status,
    appointment: { startsAt: new Date(appt.starts_at).toISOString(), day: dayLong(appt.starts_at), time: timeShort(appt.starts_at), site: appt.site_name, address: appt.site_address },
    canConfirm: canManage && future && appt.status === "pending",
    canReschedule: canManage && future && ["pending", "confirmed", "rescheduled"].includes(appt.status),
    helpPhone: "+39 000 000 0001",
    bring: "la tessera sanitaria e, se li ha, gli esami precedenti.",
  };
}

export async function linkAlternatives(code: string, kind: Kind) {
  const { appt } = await resolve(code, kind);
  return withAgent("scheduling", async (q) => {
    const a = await findAlternatives(q, appt, { limit: 3, saturdayOk: true });
    return a.map((s) => ({ slotId: s.slotId, day: dayLong(s.startsAt), time: timeShort(s.startsAt), site: s.siteName, address: s.siteAddress, saturday: s.saturday }));
  });
}

export async function linkConfirm(code: string, kind: Kind) {
  const { appt } = await resolve(code, kind);
  await withAgent("scheduling", (q) => confirmAppointment(q, appt.id, kind === "invitee" ? "link" : "delegato", { kind: kind === "invitee" ? "citizen" : "delegate" }, { from: "orchestrator" }));
  await withAgent("outreach", (q) => q.all("update contact_events set outcome = 'risposto' where invitation_id = $1 and channel = 'sms' and outcome in ('consegnato','letto')", [appt.invitation_id]));
  return linkView(code, kind);
}

export async function linkReschedule(code: string, kind: Kind, slotId: string) {
  const { appt } = await resolve(code, kind);
  const allowed = (await linkAlternatives(code, kind)).some((s) => s.slotId === slotId);
  if (!allowed) throw conflict("Questa data non è più disponibile. Scegline un'altra.");
  await withAgent("scheduling", (q) => rescheduleAppointment(q, appt.id, slotId, kind === "invitee" ? "link" : "delegato", { kind: kind === "invitee" ? "citizen" : "delegate" }, { from: "orchestrator" }));
  await withAgent("outreach", (q) => q.all("update contact_events set outcome = 'risposto' where invitation_id = $1 and channel = 'sms' and outcome in ('consegnato','letto')", [appt.invitation_id]));
  return linkView(code, kind);
}
