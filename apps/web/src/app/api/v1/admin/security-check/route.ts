import { databaseKind, withAgent, withUser } from "@/server/db";
import { route } from "@/server/http";
import { FIXED } from "@/server/seed";

/**
 * Autoverifica delle protezioni a livello di database (non dell'applicazione):
 * ruoli Postgres, privilegi e Row Level Security. Solo amministratore.
 */
export const GET = route(["administrator"], async () => {
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  try {
    await withAgent("memory", (q) => q.all("select id from clinical.documents limit 1"));
    checks.push({ name: "I moduli agentici non leggono i documenti sanitari", ok: false, detail: "lettura riuscita" });
  } catch (e) {
    checks.push({ name: "I moduli agentici non leggono i documenti sanitari", ok: /permission denied/i.test(String(e)), detail: String((e as Error).message).slice(0, 120) });
  }
  const assoc = await withUser({ sub: FIXED.users.associazione, app_role: "association_operator", org: FIXED.assocOrg, association: FIXED.association }, async (q) => ({
    citizens: (await q.all("select id from citizens")).length,
    docs: (await q.all("select id from clinical.documents")).length,
  }));
  checks.push({ name: "L'associazione non legge l'anagrafe dei cittadini", ok: assoc.citizens === 0, detail: `${assoc.citizens} righe visibili` });
  checks.push({ name: "L'associazione non legge documenti sanitari", ok: assoc.docs === 0, detail: `${assoc.docs} righe visibili` });
  const luca = await withUser({ sub: FIXED.users.luca, app_role: "citizen", citizen: FIXED.luca }, async (q) => ({
    giuliaDocs: (await q.all("select id from clinical.documents where citizen_id = $1", [FIXED.giulia])).length,
    giuliaAppts: (await q.all("select id from appointments where citizen_id = $1", [FIXED.giulia])).length,
    mariaDocs: (await q.all("select id from clinical.documents where citizen_id = $1", [FIXED.maria])).length,
  }));
  checks.push({ name: "Un cittadino non vede dati di un altro (RLS)", ok: luca.giuliaDocs === 0 && luca.giuliaAppts === 0, detail: `documenti ${luca.giuliaDocs}, appuntamenti ${luca.giuliaAppts}` });
  checks.push({ name: "Il delegato senza ambito «documenti» non vede i documenti della persona assistita", ok: luca.mariaDocs === 0, detail: `${luca.mariaDocs} righe visibili` });
  const giulia = await withUser({ sub: FIXED.users.giulia, app_role: "citizen", citizen: FIXED.giulia }, (q) => q.all("select id from clinical.documents"));
  checks.push({ name: "Il titolare vede i propri documenti", ok: giulia.length > 0, detail: `${giulia.length} documenti` });
  const op = await withUser({ sub: FIXED.users.operatore, app_role: "institutional_operator", org: "00000000-0000-4000-8000-000000000999" }, (q) => q.all("select id from citizens"));
  checks.push({ name: "Un operatore di un altro ente non vede i cittadini", ok: op.length === 0, detail: `${op.length} righe visibili` });
  const orphan = await withAgent("scheduling", (q) => q.one<{ n: number }>("select count(*)::int as n from slots where event_id is null and program in ('mammografia', 'cervicale')"));
  checks.push({ name: "Ogni posto di screening appartiene a un evento", ok: (orphan?.n ?? 1) === 0, detail: `${orphan?.n} posti senza evento` });
  const agentWrite = await withAgent("community", (q) => q.one<{ ok: boolean }>(
      `select has_table_privilege('aida_agent', 'public.prevention_events', 'insert') and has_table_privilege('aida_agent', 'public.event_registrations', 'insert')
         and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('prevention_events', 'event_registrations') and 'aida_agent' = any(roles) and cmd = 'ALL') = 2 as ok`,
    ));
  checks.push({ name: "I moduli agentici scrivono gli eventi", ok: agentWrite?.ok === true, detail: agentWrite?.ok ? "insert consentito" : "insert negato" });
  const userWrite = await withAgent("community", (q) => q.one<{ events: boolean; regs: boolean }>("select has_table_privilege('authenticated', 'public.prevention_events', 'insert') as events, has_table_privilege('authenticated', 'public.event_registrations', 'insert') as regs"));
  checks.push({ name: "Gli utenti non scrivono direttamente gli eventi", ok: userWrite?.events === false && userWrite?.regs === false, detail: `eventi ${userWrite?.events}, iscrizioni ${userWrite?.regs}` });
  // Una funzione serverless congelata a metà transazione non deve tenere bloccate le tabelle.
  // Su PGlite (una sola sessione, solo sviluppo) non c'è nessuno da bloccare: il controllo vale per i database condivisi.
  const kind = await databaseKind();
  const idle = await withAgent("orchestrator", (q) => q.one<{ v: string }>("select current_setting('idle_in_transaction_session_timeout') as v"));
  checks.push({ name: "Le transazioni rimaste aperte vengono chiuse", ok: kind === "pglite" || (!!idle && idle.v !== "0"), detail: kind === "pglite" ? "database incorporato a sessione singola" : `idle_in_transaction_session_timeout = ${idle?.v}` });
  return { ok: checks.every((c) => c.ok), checks };
});
