"use client";
import { Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiloAttesa } from "@/components/aida/Filo";
import { Avviso } from "@/components/control/Avviso";
import { type ElencoEventi, type EventoCC, TEMI } from "@/components/control/eventi";
import { EventiElenco } from "@/components/control/EventiElenco";
import { EventoForm } from "@/components/control/EventoForm";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { useApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

const EventiMappa = dynamic(() => import("@/components/control/EventiMappa"), { ssr: false, loading: () => <div className="h-[360px] rounded-sheet bg-sunken" /> });

type Vista = "tutti" | "miei" | "annullati";

/**
 * Eventi di prevenzione: tutti quelli pubblicati di tutti gli organizzatori (come nella mappa del cittadino),
 * più bozze del proprio ente. Gli annullati stanno in una vista a parte.
 */
export default function Eventi() {
  const user = useUser();
  const staff = user.role === "institutional_operator" || user.role === "administrator";
  const { data, reload } = useApi<ElencoEventi>("/prevention-events?all=1");
  useLiveRefresh(reload, (e) => e.type.startsWith("prevention_event") || e.type.startsWith("appointment"), 700);
  const [tema, setTema] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("tutti");
  const [luogo, setLuogo] = useState<{ key: string; ids: string[] } | null>(null);
  const [modulo, setModulo] = useState<{ evento?: EventoCC } | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [evidenza, setEvidenza] = useState<string | null>(null);
  const chiudiAvviso = useCallback(() => setAvviso(null), []);
  const mio = data?.myOrganizationId ?? null;
  const tutti = useMemo(() => data?.items ?? [], [data]);
  const annullatiMiei = tutti.filter((e) => e.status === "cancelled" && e.organizer.id === mio);
  const visibili = useMemo(
    () =>
      tutti
        .filter((e) =>
          vista === "annullati" ? e.status === "cancelled" && e.organizer.id === mio
          : vista === "miei" ? e.organizer.id === mio && e.status !== "cancelled"
          : e.status === "published" || (e.organizer.id === mio && e.status === "draft"),
        )
        .filter((e) => !tema || e.topic === tema),
    [tutti, vista, tema, mio],
  );
  const elenco = luogo ? visibili.filter((e) => luogo.ids.includes(e.id)) : visibili;
  const temi = TEMI.filter(([k]) => tutti.some((e) => e.topic === k && e.status !== "cancelled"));
  useEffect(() => {
    if (!evidenza) return;
    const t = setTimeout(() => setEvidenza(null), 4000);
    return () => clearTimeout(t);
  }, [evidenza]);
  const conteggio = (n: number) => `${n} ${n === 1 ? "evento" : "eventi"}`;
  return (
    <Pagina title="Eventi" wide actions={<Button onClick={() => setModulo({})}><Plus />Nuovo evento</Button>}>
      {!data ? <FiloAttesa righe={5} /> : (
        <>
          <div className="-mt-2 mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Segmenti
              value={vista}
              onChange={(v) => { setVista(v); setLuogo(null); }}
              options={[
                ["tutti", "Tutti gli eventi"],
                ["miei", "I miei", tutti.filter((e) => e.organizer.id === mio && e.status !== "cancelled").length || undefined],
                ...(annullatiMiei.length ? [["annullati", "Annullati", annullatiMiei.length] as [Vista, string, number]] : []),
              ]}
            />
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tema">
              {[[null, "Tutti i temi"] as [string | null, string], ...temi].map(([k, l]) => (
                <button key={k ?? "tutti"} type="button" role="radio" aria-checked={tema === k} onClick={() => { setTema(k); setLuogo(null); }}
                  className={cn("h-9 rounded-full px-3.5 text-[13.5px] transition-colors", tema === k ? "bg-accent font-medium text-accent-contrast" : "bg-sunken text-ink-2 hover:text-ink")}>{l}</button>
              ))}
            </div>
          </div>
          {vista !== "annullati" && <EventiMappa items={visibili} selected={luogo?.key ?? null} onSelect={(key, evs) => setLuogo(luogo?.key === key ? null : { key, ids: evs.map((e) => e.id) })} />}
          <div className="mt-6 flex items-baseline justify-between">
            <p className="text-[13.5px] text-ink-3">{luogo ? `${conteggio(elenco.length)} in questo luogo` : conteggio(elenco.length)}{vista === "tutti" && " · gli eventi online sono solo nell'elenco"}</p>
            {luogo && <button type="button" onClick={() => setLuogo(null)} className="text-[13.5px] text-accent underline-offset-4 hover:underline">Mostra tutti</button>}
          </div>
          <EventiElenco
            items={elenco}
            ownOrg={mio}
            staff={staff}
            onChanged={() => reload(true)}
            onEdit={(e) => setModulo({ evento: e })}
            onMessage={setAvviso}
            evidenza={evidenza ? [evidenza] : null}
            vuoto={vista === "miei" ? "Non hai eventi attivi. Creane uno con «Nuovo evento»." : vista === "annullati" ? "Nessun evento annullato." : undefined}
          />
        </>
      )}
      <AnimatePresence>
        {modulo && (
          <EventoForm
            key={modulo.evento?.id ?? "nuovo"}
            staff={staff}
            sites={data?.sites ?? []}
            evento={modulo.evento}
            onClose={() => setModulo(null)}
            onSaved={(id, messaggio) => {
              setModulo(null);
              if (vista === "annullati") setVista("miei");
              setTema(null);
              setLuogo(null);
              setAvviso(messaggio);
              setEvidenza(id);
              reload(true);
            }}
          />
        )}
      </AnimatePresence>
      <Avviso testo={avviso} onClose={chiudiAvviso} />
    </Pagina>
  );
}
