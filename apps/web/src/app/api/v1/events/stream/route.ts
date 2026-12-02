import { authFromRequest, type SessionUser } from "@/server/auth";
import { bus, ensureListening, type AgentPulse, type BusEvent } from "@/server/bus";
import { withSystem } from "@/server/db";
import { errorResponse } from "@/server/http";
import { unauthorized } from "@/server/errors";
import { avviaAutopilota } from "@/server/services/autopilota";

export const dynamic = "force-dynamic";
/** Su Vercel una funzione non resta aperta all'infinito: lo stream si chiude da sé e il client si ricollega. */
export const maxDuration = 300;
const STREAM_LIFETIME_MS = 270_000;
const BACKFILL_LIMIT = 200;

function visibleTo(user: SessionUser, e: Pick<BusEvent, "organizationId" | "associationId">) {
  if (user.role === "association_operator") return e.associationId === user.associationId;
  if (user.role === "institutional_operator") return !e.organizationId || e.organizationId === user.organizationId;
  return true;
}

/** Eventi registrati dopo `after` (persi durante una riconnessione), con lo stesso filtro dello stream. */
async function backfill(user: SessionUser, after: number): Promise<BusEvent[]> {
  const rows = await withSystem((q) =>
    q.all<{
      id: number; type: string; summary: string; agents: string[]; origin: BusEvent["origin"]; actor_kind: string;
      citizen_id: string | null; invitation_id: string | null; organization_id: string | null; association_id: string | null;
      correlation_id: string | null; payload: Record<string, unknown>; created_at: Date;
    }>(
      `select id, type, summary, agents, origin, actor_kind, citizen_id, invitation_id, organization_id, association_id, correlation_id, payload, created_at
       from system_events where id > $1
         and ($2::text <> 'association_operator' or association_id = $3::uuid)
         and ($2::text <> 'institutional_operator' or organization_id is null or organization_id = $4::uuid)
       order by id limit ${BACKFILL_LIMIT}`,
      [after, user.role, user.associationId, user.organizationId],
    ),
  );
  return rows.map((r) => ({
    id: Number(r.id),
    type: r.type,
    summary: r.summary,
    agents: r.agents ?? [],
    origin: r.origin,
    actorKind: r.actor_kind,
    citizenId: r.citizen_id,
    invitationId: r.invitation_id,
    organizationId: r.organization_id,
    associationId: r.association_id,
    correlationId: r.correlation_id,
    payload: r.payload ?? {},
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/**
 * Server-Sent Events: eventi di sistema e impulsi degli agenti, filtrati per ente/associazione dell'operatore.
 * `?after=<id>` recupera dal registro gli eventi persi mentre il client era disconnesso.
 */
export async function GET(req: Request) {
  const user = await authFromRequest(req).catch(() => null);
  if (!user || !["institutional_operator", "administrator", "association_operator"].includes(user.role)) return errorResponse(unauthorized());
  // Con il gestionale aperto Aida lavora da sola: il battito parte una volta e resta acceso per il processo.
  avviaAutopilota();
  await ensureListening();
  const after = Number(new URL(req.url).searchParams.get("after") ?? "");
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      let lastSent = 0;
      let pending: BusEvent[] | null = Number.isFinite(after) && after > 0 ? [] : null;
      const deliver = (e: BusEvent) => {
        if (e.id <= lastSent || !visibleTo(user, e)) return;
        lastSent = e.id;
        send("event", e);
      };
      const onEvent = (e: BusEvent) => (pending ? pending.push(e) : deliver(e));
      const onPulse = (p: AgentPulse) => {
        if (user.role !== "association_operator") send("pulse", p);
      };
      bus.on("event", onEvent);
      bus.on("pulse", onPulse);
      const ping = setInterval(() => send("ping", { t: Date.now() }), 15000);
      const lifetime = setTimeout(() => {
        cleanup();
        try { controller.close(); } catch {}
      }, STREAM_LIFETIME_MS);
      cleanup = () => {
        closed = true;
        clearInterval(ping);
        clearTimeout(lifetime);
        bus.off("event", onEvent);
        bus.off("pulse", onPulse);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch {}
      });
      if (pending) {
        // Prima gli eventi persi (in ordine), poi quelli arrivati nel frattempo, senza doppioni.
        try {
          for (const e of await backfill(user, after)) deliver(e);
        } catch (e) {
          console.error("[aida] recupero eventi", e);
        }
        const queued = pending;
        pending = null;
        for (const e of queued) deliver(e);
      }
      send("ready", { at: new Date().toISOString() });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive" } });
}
