"use client";
import { Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

export function ResetDemo() {
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  if (state === "done") return <p className="mt-3 text-[13px] text-ok">Dati dimostrativi ripristinati.</p>;
  return (
    <div className="mt-3 flex items-center gap-2">
      {state === "confirm" ? (
        <>
          <Button variant="danger" size="sm" onClick={async () => { setState("busy"); await api("/admin/reset", { method: "POST", json: {} }); setState("done"); setTimeout(() => location.reload(), 800); }}>Sì, ripristina</Button>
          <Button variant="ghost" size="sm" onClick={() => setState("idle")}>Annulla</Button>
          <span className="text-[12.5px] text-ink-3">Le modifiche fatte durante la demo andranno perse.</span>
        </>
      ) : (
        <Button variant="secondary" size="sm" disabled={state === "busy"} onClick={() => setState("confirm")}>{state === "busy" ? <Loader2 className="animate-spin" /> : <RotateCcw />}Ripristina la demo</Button>
      )}
    </div>
  );
}
