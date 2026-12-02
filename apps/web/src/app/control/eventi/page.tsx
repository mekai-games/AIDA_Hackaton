"use client";
import { Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { FiloAttesa } from "@/components/aida/Filo";
import { type ElencoEventi, TEMI } from "@/components/control/eventi";
import { EventiElenco } from "@/components/control/EventiElenco";
import { EventoForm } from "@/components/control/EventoForm";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { useApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

const EventiMappa = dynamic(() => import("@/components/control/EventiMappa"), { ssr: false, loading: () => <div className="h-[360px] rounded-sheet bg-sunken" /> });

/**
 * Eventi di prevenzione: tutti quelli disponibili di tutti gli organizzatori (come nella mappa del cittadino),
 * più bozze e annullati del proprio ente. Chi organizza crea, pubblica, annulla e genera i posti.
 */
export default function Eventi() {
  const user = useUser();
  const staff = user.role === "institutional_operator" || user.role === "administrator";
  const { data, reload } = useApi<ElencoEventi>("/prevention-events?all=1");
  useLiveRefresh(reload, (e) => e.type.startsWith("prevention_event") || e.type.startsWith("appointment"), 700);
  const [tema, setTema] = useState<string | null>(null);
  const [chi, setChi] = useState<"tutti" | "miei">("tutti");
  const [luogo, setLuogo] = useState<{ key: string; ids: string[] } | null>(null);
  const [nuovo, setNuovo] = useState(false);
  const mio = data?.myOrganizationId ?? null;
  const visibili = useMemo(() => {
    const all = data?.items ?? [];
    return all
      .filter((e) => (chi === "miei" ? e.organizer.id === mio : e.status === "published" || e.organizer.id === mio))
      .filter((e) => !tema || e.topic === tema);
  }, [data, chi, tema, mio]);
  const elenco = luogo ? visibili.filter((e) => luogo.ids.includes(e.id)) : visibili;
  const temi = TEMI.filter(([k]) => (data?.items ?? []).some((e) => e.topic === k));
  return (
    <Pagina title="Eventi" wide actions={<Button onClick={() => setNuovo(true)}><Plus />Nuovo evento</Button>}>
      {!data ? <FiloAttesa righe={5} /> : (
        <>
          <div className="-mt-2 mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Segmenti value={chi} onChange={(v) => { setChi(v); setLuogo(null); }} options={[["tutti", "Tutti gli eventi"], ["miei", "I miei", data.items.filter((e) => e.organizer.id === mio).length || undefined]]} />
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tema">
              {[[null, "Tutti i temi"] as [string | null, string], ...temi].map(([k, l]) => (
                <button key={k ?? "tutti"} type="button" role="radio" aria-checked={tema === k} onClick={() => { setTema(k); setLuogo(null); }}
                  className={cn("h-9 rounded-full px-3.5 text-[13.5px] transition-colors", tema === k ? "bg-accent font-medium text-accent-contrast" : "bg-sunken text-ink-2 hover:text-ink")}>{l}</button>
              ))}
            </div>
          </div>
          <EventiMappa items={visibili} selected={luogo?.key ?? null} onSelect={(key, evs) => setLuogo(luogo?.key === key ? null : { key, ids: evs.map((e) => e.id) })} />
          <div className="mt-6 flex items-baseline justify-between">
            <p className="text-[13.5px] text-ink-3">{luogo ? `${elenco.length} ${elenco.length === 1 ? "evento" : "eventi"} in questo luogo` : `${elenco.length} ${elenco.length === 1 ? "evento" : "eventi"}`}</p>
            {luogo && <button type="button" onClick={() => setLuogo(null)} className="text-[13.5px] text-accent underline-offset-4 hover:underline">Mostra tutti</button>}
          </div>
          <EventiElenco items={elenco} ownOrg={mio} staff={staff} onChanged={() => reload(true)} />
        </>
      )}
      <AnimatePresence>
        {nuovo && <EventoForm staff={staff} sites={data?.sites ?? []} onClose={() => setNuovo(false)} onSaved={() => { setNuovo(false); setChi("miei"); reload(true); }} />}
      </AnimatePresence>
    </Pagina>
  );
}
