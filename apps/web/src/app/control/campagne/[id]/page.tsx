"use client";
import { ArrowLeft, Loader2, Upload } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { FiloAttesa, FiloCampagna } from "@/components/aida/Filo";
import { D, E, passo } from "@/components/aida/motion";
import { periodo, STATO_CAMPAGNA } from "@/components/control/campagna";
import { BarrierChart, ChannelBars, TrendChart } from "@/components/control/charts";
import { MiniAgenda } from "@/components/control/MiniAgenda";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina, useUser } from "@/components/control/Shell";
import { type ElencoEventi, type EventoCC } from "@/components/control/eventi";
import { Avviso } from "@/components/control/Avviso";
import { EventiElenco } from "@/components/control/EventiElenco";
import { EventoForm } from "@/components/control/EventoForm";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface O {
  kpis: { sent: number; reached: number; confirmed: number; presented: number };
  toReach: number;
  series: { day: string; confirmed: number; reached: number }[];
  channels: { channel: string; label: string; attempts: number; answered: number; rate: number }[];
  barriers: { key: string; name: string; n: number }[];
  barriersByDistrict: { district: string; key: string; n: number }[];
  campaigns: { id: string; name: string; status: string; programLabel: string; district: string | null; starts_on: string; ends_on: string; total: number }[];
}

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const user = useUser();
  const { data, reload } = useApi<O>(`/campaigns/${id}`);
  useLiveRefresh(reload, undefined, 700);
  const [vista, setVista] = useState<"adesioni" | "canali" | "barriere">("adesioni");
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const c = data?.campaigns.find((x) => x.id === id);
  // Come sul server: attivare, chiudere e importare spetta all'ente (l'amministrazione vede, non gestisce).
  const puoGestire = user.role === "institutional_operator";
  const setStatus = async (status: string) => {
    setBusy(true);
    setErrore(null);
    try {
      await api(`/campaigns/${id}`, { method: "PATCH", json: { status } });
      await reload(true);
    } catch (e) {
      setErrore((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const st = c ? STATO_CAMPAGNA[c.status] ?? STATO_CAMPAGNA.closed : null;
  return (
    <Pagina
      title={c?.name ?? "Campagna"}
      actions={
        <>
          {c && puoGestire && c.status !== "active" && <Button disabled={busy} onClick={() => setStatus("active")}>{busy && <Loader2 className="animate-spin" />}{c.status === "closed" ? "Riapri" : "Attiva"}</Button>}
          {c && puoGestire && c.status === "active" && <Button variant="ghost" disabled={busy} onClick={() => setStatus("closed")}>Chiudi campagna</Button>}
        </>
      }
    >
      <div className="-mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink-3">
        <Link href="/control/campagne" className="inline-flex items-center gap-1 hover:text-ink"><ArrowLeft className="size-3.5" />Campagne</Link>
        {c && st && <><span aria-hidden>/</span><span className="inline-flex items-center gap-2 text-ink-2"><span className={cn("size-2 rounded-full", st.punto)} />{st.parola}</span><span>{c.programLabel} · {c.district ?? "tutti i distretti"} · {periodo(c)}</span></>}
      </div>
      {errore && <p role="alert" className="mt-4 max-w-2xl rounded-lg bg-crit-soft px-4 py-3 text-[14px] text-crit">{errore}</p>}

      {!data || !c ? <FiloAttesa righe={5} className="mt-12 max-w-3xl" /> : c.total === 0 ? (
        <div className="mt-12 max-w-2xl">
          <h2 className="font-display text-[32px] font-semibold leading-[1.16] tracking-[-0.03em]">Questa campagna non ha ancora persone da invitare.</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
            {puoGestire ? "Carica l'elenco: Aida prepara un invito per ciascuna. Nessuno viene contattato finché la campagna resta in bozza." : "L'elenco delle persone lo carica l'ente che gestisce la campagna."}
          </p>
          {puoGestire && <Importa id={id} onDone={() => reload(true)} grande />}
        </div>
      ) : (
        <>
          <section className="mt-9">
            <motion.h2 {...passo(0)} className="font-display text-[36px] font-semibold leading-[1.14] tracking-[-0.035em]">
              <Cifra value={data.toReach} className="text-accent" /> persone non sono ancora state raggiunte.
            </motion.h2>
            <motion.p {...passo(1)} className="mt-1 font-display text-[36px] font-semibold leading-[1.14] tracking-[-0.035em] text-ink-3">
              <Cifra value={data.kpis.confirmed} className="text-ink" /> appuntamenti sono confermati.
            </motion.p>
            <motion.div {...passo(2)} className="mt-10">
              <FiloCampagna total={data.kpis.sent} tappe={[{ key: "presentate", label: "presentate", value: data.kpis.presented }, { key: "confermate", label: "confermate", value: data.kpis.confirmed }, { key: "raggiunte", label: "raggiunte", value: data.kpis.reached }]} />
            </motion.div>
          </section>

          <MiniAgenda campaignId={id} puoGestire={puoGestire} />

          <section className="mt-16" aria-label="Andamento">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Andamento</h2>
              <Segmenti value={vista} onChange={setVista} options={[["adesioni", "Adesioni"], ["canali", "Canali"], ["barriere", "Barriere"]]} />
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={vista} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve, ease: E.arrivo }}>
                {vista === "adesioni" && <TrendChart data={data.series} />}
                {vista === "canali" && <div className="max-w-2xl"><ChannelBars data={data.channels} /></div>}
                {vista === "barriere" && <BarrierChart categories={data.barriers} byDistrict={data.barriersByDistrict} />}
              </motion.div>
            </AnimatePresence>
          </section>

          <EventiCampagna campaignId={id} puoGestire={puoGestire && c.status !== "closed"} />

          {puoGestire && c.status !== "closed" && (
            <section className="mt-16 max-w-2xl">
              <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Aggiungi persone</h2>
              <Importa id={id} onDone={() => reload(true)} />
            </section>
          )}
        </>
      )}
    </Pagina>
  );
}

function Importa({ id, onDone, grande = false }: { id: string; onDone: () => void; grande?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [esito, setEsito] = useState<{ ok: boolean; testo: string } | null>(null);
  const carica = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    setEsito(null);
    try {
      const r = await api<{ created: number; errors: { row: number; error: string }[] }>(`/campaigns/${id}/import`, { method: "POST", body: await file.text(), headers: { "content-type": "text/csv" } });
      setEsito({ ok: r.created > 0, testo: `${r.created} ${r.created === 1 ? "persona aggiunta" : "persone aggiunte"}.${r.errors.length ? ` Da correggere: ${r.errors.slice(0, 4).map((e) => `riga ${e.row} (${e.error})`).join(", ")}${r.errors.length > 4 ? ` e altre ${r.errors.length - 4}` : ""}.` : ""}` });
      onDone();
    } catch (e) {
      setEsito({ ok: false, testo: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={grande ? "mt-7" : "mt-4"}>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); void carica(e.dataTransfer.files[0]); }}
        className={cn("flex cursor-pointer items-center gap-4 rounded-sheet border-2 border-dashed border-line-strong px-6 transition-colors hover:border-thread hover:bg-calm", grande ? "py-9" : "py-5")}
      >
        <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" disabled={busy} onChange={(e) => { void carica(e.target.files?.[0]); e.target.value = ""; }} />
        {busy ? <Loader2 className="size-5 animate-spin text-ink-3" /> : <Upload className="size-5 text-ink-3" />}
        <span><span className="block text-[15px] font-medium">{busy ? "Carico l'elenco" : "Carica un elenco di persone"}</span><span className="block text-[12.5px] text-ink-3">File CSV con: nome; cognome; anno_nascita; distretto; cellulare; fisso; lingua</span></span>
      </label>
      {esito && <p className={cn("mt-3 text-[13.5px]", esito.ok ? "text-ok" : "text-persona-text")}>{esito.testo}</p>}
    </div>
  );
}

/** La campagna è la comunicazione; gli eventi sono ciò che promuove (date, luoghi, posti). */
function EventiCampagna({ campaignId, puoGestire }: { campaignId: string; puoGestire: boolean }) {
  const { data, reload } = useApi<ElencoEventi>("/prevention-events?all=1");
  useLiveRefresh(reload, (e) => e.type.startsWith("prevention_event") || e.type.startsWith("appointment"), 900);
  const [modulo, setModulo] = useState<{ evento?: EventoCC } | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [evidenza, setEvidenza] = useState<string | null>(null);
  const chiudiAvviso = useCallback(() => setAvviso(null), []);
  const items = (data?.items ?? []).filter((e) => e.campaignId === campaignId && e.status !== "cancelled");
  return (
    <section className="mt-16" aria-label="Eventi della campagna">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Eventi della campagna</h2>
          <p className="mt-1 text-[13.5px] text-ink-3">Ciò che la campagna promuove: chi è invitato e chi li trova sulla mappa prenota dagli stessi posti.</p>
        </div>
        {puoGestire && <Button variant="secondary" onClick={() => setModulo({})}>Nuovo evento</Button>}
      </div>
      <div className="mt-4">
        {data ? (
          <EventiElenco items={items} ownOrg={data.myOrganizationId ?? null} staff onChanged={() => reload(true)} onEdit={(e) => setModulo({ evento: e })} onMessage={setAvviso}
            evidenza={evidenza ? [evidenza] : null} vuoto="Nessun evento legato a questa campagna. Creane uno con «Nuovo evento»." />
        ) : <FiloAttesa righe={2} />}
      </div>
      <AnimatePresence>
        {modulo && (
          <EventoForm key={modulo.evento?.id ?? "nuovo"} staff sites={data?.sites ?? []} campaignId={campaignId} evento={modulo.evento} onClose={() => setModulo(null)}
            onSaved={(id, messaggio) => { setModulo(null); setAvviso(messaggio); setEvidenza(id); reload(true); }} />
        )}
      </AnimatePresence>
      <Avviso testo={avviso} onClose={chiudiAvviso} />
    </section>
  );
}
