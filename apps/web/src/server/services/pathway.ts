import "server-only";
import type { Q } from "../db";
import { whenLong } from "../util";

/**
 * Il percorso di screening è derivato dallo stato reale di invito e appuntamento (stato unico persistente):
 * l'avanzamento rappresenta solo attività completate, mai valutazioni cliniche.
 */
export async function syncScreeningPathway(q: Q, citizenId: string) {
  const paths = await q.all<{ id: string; program: string }>(
    "select id, program from care_pathways where citizen_id = $1 and program in ('mammografia','cervicale') and status = 'active'",
    [citizenId],
  );
  for (const p of paths) {
    const a = await q.one<{ id: string; status: string; starts_at: string; site_name: string; invitation_status: string | null; admin_notes: string | null }>(
      `select a.id, a.status, a.starts_at, s.name as site_name, i.status as invitation_status, a.admin_notes
       from appointments a join sites s on s.id = a.site_id left join invitations i on i.id = a.invitation_id
       left join prevention_campaigns pc on pc.id = i.campaign_id
       where a.citizen_id = $1 and (pc.program = $2 or a.title ilike $3)
       order by a.created_at desc limit 1`,
      [citizenId, p.program, p.program === "mammografia" ? "mammografia%" : "screening cervicale%"],
    );
    if (!a) continue;
    const reached = a.invitation_status && a.invitation_status !== "inviato";
    const confirmed = ["confirmed", "rescheduled"].includes(a.status);
    const done = a.status === "completed";
    const cancelled = a.status === "cancelled";

    await q.all(
      `update pathway_steps set status = $2, title = $3, description = $4, updated_at = now(),
         occurs_at = coalesce(occurs_at, case when $2 = 'done' then now() else null end)
       where pathway_id = $1 and kind = 'contatto'`,
      [
        p.id,
        reached || confirmed || done ? "done" : "current",
        reached || confirmed || done ? "Contatto con Aida" : "Conferma la tua presenza",
        confirmed ? "Presenza confermata." : reached ? "Aida ti ha raggiunto." : "Conferma o scegli un'altra data: bastano due tocchi.",
      ],
    );
    await q.all(
      `update pathway_steps set status = $2, title = $3, occurs_at = $4, responsible = $5, appointment_id = $6, admin_info = coalesce($7, admin_info), updated_at = now()
       where pathway_id = $1 and kind = 'appuntamento'`,
      [
        p.id,
        done ? "done" : cancelled ? "cancelled" : confirmed ? "current" : "upcoming",
        done ? "Appuntamento svolto" : cancelled ? "Appuntamento disdetto" : confirmed ? "Appuntamento confermato" : "Appuntamento da confermare",
        a.starts_at,
        a.site_name,
        a.id,
        a.admin_notes,
      ],
    );
    await q.all(
      `update pathway_steps set status = $2, updated_at = now(), occurs_at = case when $2 = 'done' then $3::timestamptz else occurs_at end
       where pathway_id = $1 and kind = 'visita'`,
      [p.id, done ? "done" : "upcoming", a.starts_at],
    );
    // Se l'appuntamento è confermato, il passo "contatto" è concluso e quello successivo diventa il corrente.
    void whenLong;
  }
}
