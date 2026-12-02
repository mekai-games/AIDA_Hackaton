import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { AgentKey } from "./agents/registry";
import { type AgentPulse, type BusEvent, encodeSignal } from "./bus";
import { EVENTS_CHANNEL, type Q, withSystem } from "./db";
import { GuardianBlock } from "./errors";

/** Contesto asincrono vuoto, preso al caricamento del modulo: fuori da qualunque transazione in corso. */
const fuoriDaOgniTransazione = AsyncLocalStorage.snapshot();

/**
 * Scrive nel registro anche quando la transazione corrente verrà annullata.
 * Serve per i blocchi del Guardian: l'operazione bloccata si annulla, ma il blocco deve restare (registro e Dal vivo).
 * Parte dopo la transazione corrente, in una transazione sua.
 */
/** Esegue fn nel contesto vuoto (nessuna transazione né richiesta): per timer di lunga durata come quelli di Aida al lavoro. */
export function eseguiFuori(fn: () => void) {
  fuoriDaOgniTransazione(fn);
}

export function registraComunque(fn: (q: Q) => Promise<unknown>) {
  fuoriDaOgniTransazione(() =>
    setTimeout(() => {
      withSystem(fn).catch((e) => console.error("[aida] registro fuori transazione", e));
    }, 0),
  );
}

export interface EmitInput {
  type: string;
  summary: string;
  agents?: AgentKey[];
  actorKind?: "citizen" | "delegate" | "operator" | "association" | "agent" | "system";
  actorId?: string | null;
  citizenId?: string | null;
  invitationId?: string | null;
  organizationId?: string | null;
  associationId?: string | null;
  correlationId?: string | null;
  payload?: Record<string, unknown>;
  origin?: "real" | "synthetic" | "simulated";
}

/**
 * Pubblica un segnale in tempo reale sul database. NOTIFY è transazionale: PostgreSQL lo consegna
 * a tutti i servizi in ascolto solo dopo il commit, e lo scarta se la transazione viene annullata.
 */
async function notify(q: Q, s: { k: "event"; e: BusEvent } | { k: "pulse"; p: AgentPulse }) {
  await q.all("select pg_notify($1, $2)", [EVENTS_CHANNEL, encodeSignal(s)]);
}

/** Registra un evento di sistema (registro persistente) e lo pubblica in tempo reale dopo il commit. */
export async function emit(q: Q, e: EmitInput) {
  const row = await q.one<{ id: number; created_at: string }>(
    `insert into system_events (type, correlation_id, actor_kind, actor_id, citizen_id, invitation_id, organization_id, association_id, agents, summary, payload, origin)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id, created_at`,
    [
      e.type,
      e.correlationId ?? null,
      e.actorKind ?? "agent",
      e.actorId ?? null,
      e.citizenId ?? null,
      e.invitationId ?? null,
      e.organizationId ?? null,
      e.associationId ?? null,
      e.agents ?? [],
      e.summary,
      JSON.stringify(e.payload ?? {}),
      e.origin ?? "real",
    ],
  );
  const ev: BusEvent = {
    id: Number(row!.id),
    type: e.type,
    summary: e.summary,
    agents: e.agents ?? [],
    origin: e.origin ?? "real",
    actorKind: e.actorKind ?? "agent",
    citizenId: e.citizenId ?? null,
    invitationId: e.invitationId ?? null,
    organizationId: e.organizationId ?? null,
    associationId: e.associationId ?? null,
    correlationId: e.correlationId ?? null,
    payload: e.payload ?? {},
    createdAt: new Date(row!.created_at).toISOString(),
  };
  await notify(q, { k: "event", e: ev });
  return Number(row!.id);
}

/**
 * Esegue un'operazione come compito di un modulo agentico: stato "working", registro del compito,
 * contatori e impulso per l'Agent Studio (con il modulo che l'ha richiesto, per animare la connessione).
 */
export async function track<T>(
  q: Q,
  agent: AgentKey,
  kind: string,
  input: Record<string, unknown>,
  fn: () => Promise<T>,
  opts: { from?: AgentKey; correlationId?: string | null } = {},
): Promise<T> {
  const task = await q.one<{ id: string }>(
    "insert into agent_tasks (agent_key, correlation_id, kind, status, input) values ($1,$2,$3,'running',$4) returning id",
    [agent, opts.correlationId ?? null, kind, JSON.stringify(input)],
  );
  const at = new Date().toISOString();
  await notify(q, { k: "pulse", p: { kind: "agent", agent, status: "working", task: kind, from: opts.from ?? "orchestrator", correlationId: opts.correlationId, at } });
  try {
    const out = await fn();
    await q.all("update agent_tasks set status='done', output=$2, finished_at=now() where id=$1", [task!.id, JSON.stringify(summarize(out))]);
    await q.all("update agents set ops_count = ops_count + 1, last_activity_at = now(), last_activity = $2, status = 'idle' where key = $1", [agent, kind]);
    return out;
  } catch (err) {
    const blocked = (err as { code?: string })?.code === "guardian_blocked" || (err as { code?: string })?.code === "confirmation_required";
    const error = String((err as Error)?.message ?? err);
    await q.all("update agent_tasks set status=$2, error=$3, finished_at=now() where id=$1", [task!.id, blocked ? "blocked" : "failed", error]);
    // L'errore annulla la transazione e con lei il compito: un blocco del Guardian resta comunque nel registro dei compiti.
    if (err instanceof GuardianBlock) {
      registraComunque((s) =>
        s.all(
          `insert into agent_tasks (id, agent_key, correlation_id, kind, status, input, error, finished_at) values ($1,$2,$3,$4,'blocked',$5,$6,now())
           on conflict (id) do update set status = 'blocked', error = excluded.error, finished_at = excluded.finished_at`,
          [task!.id, agent, opts.correlationId ?? null, kind, JSON.stringify(input), error],
        ),
      );
    }
    if (!blocked) await q.all("update agents set error_count = error_count + 1, last_activity_at = now(), last_activity = $2 where key = $1", [agent, `errore: ${kind}`]);
    await notify(q, { k: "pulse", p: { kind: "agent", agent, status: "error", task: kind, from: opts.from, correlationId: opts.correlationId, at: new Date().toISOString() } });
    throw err;
  }
}

function summarize(v: unknown): unknown {
  if (v == null) return null;
  const s = JSON.stringify(v);
  return s.length > 4000 ? { truncated: true, preview: s.slice(0, 4000) } : v;
}

export async function audit(
  q: Q,
  a: { entity: string; entityId: string; action: string; field?: string; before?: unknown; after?: unknown; actorKind: string; actorId?: string | null; organizationId?: string | null; reason?: string },
) {
  await q.all(
    `insert into audit_log (entity, entity_id, action, field, before, after, actor_kind, actor_id, organization_id, reason)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      a.entity,
      a.entityId,
      a.action,
      a.field ?? null,
      a.before === undefined ? null : JSON.stringify(a.before),
      a.after === undefined ? null : JSON.stringify(a.after),
      a.actorKind,
      a.actorId ?? null,
      a.organizationId ?? null,
      a.reason ?? null,
    ],
  );
}

/**
 * Notifiche verso l'app: il testo sulla schermata di blocco è sempre generico (nessuna informazione sanitaria).
 * Destinatari: il titolare con l'app e i delegati attivi con ambito "notifiche".
 */
export async function notifyCitizen(
  q: Q,
  citizenId: string,
  n: { kind: string; title: string; body: string; refType?: string; refId?: string },
) {
  const recipients = await q.all<{ user_id: string }>(
    `select id as user_id from app_users where citizen_id = $1 and role in ('citizen','authorized_delegate')
     union
     select delegate_user_id as user_id from authorized_delegates where citizen_id = $1 and status = 'active' and delegate_user_id is not null and 'notifiche' = any(scopes)`,
    [citizenId],
  );
  for (const r of recipients) {
    await q.all(
      `insert into notifications (user_id, citizen_id, kind, title, body, ref_type, ref_id) values ($1,$2,$3,$4,$5,$6,$7)`,
      [r.user_id, citizenId, n.kind, n.title, n.body, n.refType ?? null, n.refId ?? null],
    );
  }
  return recipients.length;
}

export async function openIntervention(
  q: Q,
  i: { kind: string; reason: string; citizenId?: string | null; invitationId?: string | null; organizationId?: string | null; associationId?: string | null; createdBy: string; priority?: "normale" | "alta" },
) {
  const row = await q.one<{ id: string }>(
    `insert into human_interventions (kind, priority, citizen_id, invitation_id, organization_id, association_id, reason, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [i.kind, i.priority ?? "normale", i.citizenId ?? null, i.invitationId ?? null, i.organizationId ?? null, i.associationId ?? null, i.reason, i.createdBy],
  );
  await emit(q, {
    type: "intervention.created",
    summary: `Richiesto intervento umano: ${i.reason}`,
    agents: ["orchestrator"],
    citizenId: i.citizenId,
    invitationId: i.invitationId,
    organizationId: i.organizationId,
    associationId: i.associationId,
    payload: { interventionId: row!.id, kind: i.kind },
  });
  return row!.id;
}

export const newCorrelation = () => randomUUID();
