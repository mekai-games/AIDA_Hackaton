import { authFromRequest } from "@/server/auth";
import { bus, type AgentPulse, type BusEvent } from "@/server/bus";
import { errorResponse } from "@/server/http";
import { unauthorized } from "@/server/errors";
import { avviaAutopilota } from "@/server/services/autopilota";

export const dynamic = "force-dynamic";

/** Server-Sent Events: eventi di sistema e impulsi degli agenti, filtrati per ente/associazione dell'operatore. */
export async function GET(req: Request) {
  const user = await authFromRequest(req).catch(() => null);
  if (!user || !["institutional_operator", "administrator", "association_operator"].includes(user.role)) return errorResponse(unauthorized());
  // Con il gestionale aperto Aida lavora da sola: il battito parte una volta e resta acceso per il processo.
  avviaAutopilota();
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      const onEvent = (e: BusEvent) => {
        if (user.role === "association_operator" && e.associationId !== user.associationId) return;
        if (user.role === "institutional_operator" && e.organizationId && e.organizationId !== user.organizationId) return;
        send("event", e);
      };
      const onPulse = (p: AgentPulse) => {
        if (user.role !== "association_operator") send("pulse", p);
      };
      bus.on("event", onEvent);
      bus.on("pulse", onPulse);
      const ping = setInterval(() => send("ping", { t: Date.now() }), 15000);
      send("ready", { at: new Date().toISOString() });
      cleanup = () => {
        clearInterval(ping);
        bus.off("event", onEvent);
        bus.off("pulse", onPulse);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive" } });
}
