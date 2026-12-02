"use client";
import { Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

export function ResetDemo() {
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [errore, setErrore] = useState<string | null>(null);
  if (state === "done") return <p className="mt-3 text-[13px] text-ok">Dati dimostrativi ripristinati.</p>;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {state === "confirm" ? (
        <>
          <Button variant="danger" size="sm" onClick={async () => {
            setState("busy");
            try {
              await api("/admin/reset", { method: "POST", json: {} });
              setState("done");
              setTimeout(() => location.reload(), 800);
            } catch (e) {
              setState("idle");
              setErrore((e as Error).message);
            }
          }}>Sì, ripristina</Button>
          <Button variant="ghost" size="sm" onClick={() => setState("idle")}>Annulla</Button>
          <span className="text-[12.5px] text-ink-3">Le modifiche fatte durante la demo andranno perse.</span>
        </>
      ) : (
        <Button variant="secondary" size="sm" disabled={state === "busy"} onClick={() => { setErrore(null); setState("confirm"); }}>{state === "busy" ? <Loader2 className="animate-spin" /> : <RotateCcw />}Ripristina la demo</Button>
      )}
      {errore && <span role="alert" className="text-[12.5px] text-crit">{errore}</span>}
    </div>
  );
}
