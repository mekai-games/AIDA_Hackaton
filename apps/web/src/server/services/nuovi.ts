import "server-only";
import type { SessionUser } from "../auth";
import { withSystem } from "../db";
import { env } from "../env";
import { badRequest, notFound } from "../errors";
import { emit } from "../events";
import { dayShort, linkCode, timeShort } from "../util";

/**
 * Persone nuove dall'app (solo AIDA_DEMO_MODE): chi crea un account vuoto in Aida Personal compare nel
 * Control Center e l'operatore la invita con un tocco. L'appuntamento arriva sull'app in pochi secondi.
 * Tutto è dimostrativo: nessun SMS, nessuna lettera reale.
 */

const NUOVO = "nuovo-%@demo.aida.local";

export async function listNuovi(user: SessionUser) {
  if (!env().demoMode) return { items: [] };
  const items = await withSystem((q) =>
    q.all<{ citizenId: string; name: string; at: string; invited: boolean; appointmentLabel: string | null }>(
      `select c.id as "citizenId", trim(c.first_name || ' ' || c.last_name) as name, u.created_at as at,
              exists (select 1 from invitations i where i.citizen_id = c.id) as invited,
              (select a.title || ' · ' || to_char(a.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI') from appointments a
                where a.citizen_id = c.id order by a.created_at desc limit 1) as "appointmentLabel"
       from app_users u join citizens c on c.id = u.citizen_id
       where u.email like $1 and c.organization_id = $2 and u.created_at > now() - interval '2 days'
       order by u.created_at desc limit 6`,
      [NUOVO, user.organizationId],
    ),
  );
  return { items };
}

export async function invitaNuovo(user: SessionUser, citizenId: string) {
  if (!env().demoMode) throw notFound("Persona");
  return withSystem(async (q) => {
    const c = await q.one<{ id: string; first_name: string; organization_id: string; user_id: string }>(
      `select c.id, c.first_name, c.organization_id, u.id as user_id
       from citizens c join app_users u on u.citizen_id = c.id
       where c.id = $1 and u.email like $2 and c.organization_id = $3`,
      [citizenId, NUOVO, user.organizationId],
    );
    if (!c) throw notFound("Persona");
    if (await q.one("select 1 from invitations where citizen_id = $1", [c.id])) throw badRequest("Questa persona è già stata invitata.");

    const camp = await q.one<{ id: string }>(
      "select id from prevention_campaigns where organization_id = $1 and program = 'cervicale' and status = 'active' order by created_at limit 1",
      [c.organization_id],
    );
    if (!camp) throw badRequest("Nessuna campagna di screening cervicale attiva.");

    // Il primo posto libero tra due e tre settimane, in un giorno feriale e in orario d'ufficio, preferendo il Centro.
    const slot = await q.one<{ id: string; site_id: string; starts_at: string; duration_min: number; site_name: string; address: string }>(
      `select sl.id, sl.site_id, sl.starts_at, sl.duration_min, s.name as site_name, s.address
       from slots sl join sites s on s.id = sl.site_id
       where sl.program = 'cervicale' and sl.status = 'free' and s.organization_id = $1
         and sl.starts_at between now() + interval '2 days' and now() + interval '21 days'
         and extract(isodow from sl.starts_at at time zone 'Europe/Rome') between 1 and 5
         and extract(hour from sl.starts_at at time zone 'Europe/Rome') between 9 and 16
       order by (s.district = 'Centro') desc, sl.starts_at
       limit 1`,
      [c.organization_id],
    );
    if (!slot) throw badRequest("Nessun posto libero nelle prossime tre settimane.");
    const taken = await q.all("update slots set status = 'taken' where id = $1 and status = 'free' returning id", [slot.id]);
    if (taken.length === 0) throw badRequest("Il posto è appena stato preso: riprova.");

    const inv = await q.one<{ id: string }>(
      "insert into invitations (campaign_id, citizen_id, status, letter_status, link_code, link_expires_at) values ($1, $2, 'inviato', 'inviata', $3, now() + interval '45 days') returning id",
      [camp.id, c.id, linkCode()],
    );
    const appt = await q.one<{ id: string }>(
      `insert into appointments (citizen_id, invitation_id, organization_id, site_id, slot_id, title, kind, starts_at, duration_min, status, admin_notes)
       values ($1, $2, $3, $4, $5, 'Screening cervicale', 'screening', $6, $7, 'pending', 'Porta la tessera sanitaria e la lettera di invito, se l''hai.')
       returning id`,
      [c.id, inv!.id, c.organization_id, slot.site_id, slot.id, slot.starts_at, slot.duration_min],
    );

    const path = await q.one<{ id: string }>(
      `insert into care_pathways (citizen_id, organization_id, program, title, description, assigned_by)
       values ($1, $2, 'cervicale', 'Screening cervicale', 'Programma di prevenzione gratuito: test HPV ogni cinque anni dai 30 ai 64 anni.', 'Centro Screening · ASL Demo')
       returning id`,
      [c.id, c.organization_id],
    );
    const steps: unknown[][] = [
      [1, "invito", "Invito ricevuto", "Invito dal Centro Screening con appuntamento già fissato.", new Date().toISOString(), "done", "Centro Screening · ASL Demo", null, null],
      [2, "contatto", "Conferma la tua presenza", "Conferma o scegli un'altra data: bastano due tocchi.", null, "current", "Aida · Centro Screening", null, null],
      [3, "appuntamento", "Appuntamento", "Screening cervicale.", slot.starts_at, "upcoming", slot.site_name, "Porta la tessera sanitaria e la lettera di invito.", appt!.id],
      [4, "visita", "Esame effettuato", "Segnato dalla struttura il giorno dell'esame.", null, "upcoming", "Struttura di screening", null, null],
      [5, "documento", "Esito disponibile", "Il risultato arriva per lettera o nello spazio sanitario dell'app, se condiviso dall'ente.", null, "upcoming", "Centro Screening · ASL Demo", null, null],
    ];
    for (const s of steps) {
      await q.all(
        `insert into pathway_steps (pathway_id, citizen_id, position, kind, title, description, occurs_at, status, responsible, admin_info, appointment_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [path!.id, c.id, ...s],
      );
    }

    const quando = `${dayShort(slot.starts_at)} alle ${timeShort(slot.starts_at)}`;
    await q.all(
      `insert into notifications (user_id, citizen_id, kind, title, body, ref_type, ref_id)
       values ($1, $2, 'appuntamento_nuovo', 'Nuovo appuntamento', $3, 'appointment', $4)`,
      [c.user_id, c.id, `Screening cervicale ${quando}, ${slot.site_name}. Conferma o cambia data in Aida.`, appt!.id],
    );
    await emit(q, {
      type: "invitation.created",
      summary: `Invito dal Control Center a ${c.first_name}: screening cervicale ${quando} · dimostrativo`,
      agents: ["orchestrator"],
      actorKind: "operator",
      actorId: user.id,
      citizenId: c.id,
      invitationId: inv!.id,
      organizationId: c.organization_id,
      origin: "simulated",
    });
    return { invitationId: inv!.id, appointmentId: appt!.id, label: `Screening cervicale · ${quando}, ${slot.site_name}` };
  });
}
