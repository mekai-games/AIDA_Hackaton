"use client";
import { Check, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { FiloAttesa, FiloCampagna, FiloStato } from "@/components/aida/Filo";
import { D, E, passo } from "@/components/aida/motion";
import { PresenzaAida } from "@/components/aida/PresenzaAida";
import { BarrierChart, ChannelBars, TrendChart } from "@/components/control/charts";
import { Segmenti } from "@/components/control/Segmenti";
import { NotaContesto, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, ApiError, useApi } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtAgo, fmtDuration, fmtTime } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { usePresence } from "@/lib/presence";
import { cn } from "@/lib/utils";

interface Need { kind: "intervento" | "fatto" | "proposta"; id: string; sub: string; text: string; quote?: string | null; citizenId: string | null; citizenName: string | null; at: string; priority: "normale" | "alta" }
interface Nuovo { citizenId: string; name: string; at: string; invited: boolean; appointmentLabel: string | null }
interface Overview {
  scope: { label: string };
  kpis: { sent: number; reached: number; confirmed: number; presented: number };
  toReach: number;
  needsYou: Need[];
  series: { day: string; confirmed: number; reached: number }[];
  channels: { channel: string; label: string; attempts: number; answered: number; rate: number }[];
  barriers: { key: string; name: string; n: number }[];
  barriersByDistrict: { district: string; key: string; n: number }[];
  campaigns: { id: string; name: string; status: string }[];
}

export default function Oggi() {
  const user = useUser();
  const now = useNow();
  const [campaign, setCampaign] = useState("");
  const [vista, setVista] = useState<"adesioni" | "canali" | "barriere">("adesioni");
  const { data, reload } = useApi<Overview>(`/control/overview${campaign ? `?campaignId=${campaign}` : ""}`);
  const nuovi = useApi<{ items: Nuovo[] }>("/control/nuovi");
  useLiveRefresh((silent) => { reload(silent); nuovi.reload(silent); });
  const h = now ? new Date(now).getHours() : 9;
  const saluto = h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera";

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col px-10 pb-8 pt-9 lg:h-dvh lg:min-h-[640px] lg:basso:pb-6 lg:basso:pt-6">
      <div className="flex shrink-0 items-center justify-between gap-4 text-[14px] text-ink-3">
        <p>{saluto}, {user.name.split(" ")[0]}.</p>
        <select value={campaign} onChange={(e) => setCampaign(e.target.value)} className="h-8 cursor-pointer rounded-control bg-transparent px-1 text-[13.5px] text-ink-2 outline-none hover:text-ink" aria-label="Campagna">
          <option value="">Tutte le campagne attive</option>
          {data?.campaigns.filter((c) => c.status !== "draft").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {!data ? (
        <FiloAttesa righe={5} className="mt-12 max-w-3xl" />
      ) : (
        <>
          <section className="mt-6 shrink-0 lg:basso:mt-4" aria-label="Stato delle campagne">
            <motion.h1 {...passo(0)} className="font-display text-[40px] font-semibold leading-[1.14] tracking-[-0.035em]">
              <Cifra value={data.toReach} className="text-accent" /> persone non sono ancora state raggiunte.
            </motion.h1>
            <motion.p {...passo(1)} className="mt-1 font-display text-[40px] font-semibold leading-[1.14] tracking-[-0.035em] text-ink-3">
              <Cifra value={data.kpis.confirmed} className="text-ink" /> appuntamenti sono confermati.
            </motion.p>
          </section>

          {/* Su schermo grande tutto sta in una schermata: due colonne alte quanto lo spazio rimasto, gli elenchi mostrano le righe che ci entrano. */}
          <div className="mt-10 grid gap-10 lg:min-h-0 lg:basso:mt-7 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-10">
            <div className="flex min-h-0 flex-col">
              <motion.div {...passo(2)} className="shrink-0">
                <FiloCampagna
                  total={data.kpis.sent}
                  tappe={[
                    { key: "presentate", label: "presentate", value: data.kpis.presented },
                    { key: "confermate", label: "confermate", value: data.kpis.confirmed },
                    { key: "raggiunte", label: "raggiunte", value: data.kpis.reached },
                  ]}
                />
              </motion.div>
              <motion.section {...passo(3)} className="mt-10 flex min-h-0 flex-1 flex-col rounded-sheet bg-surface px-7 py-6 shadow-xs lg:basso:mt-7 lg:basso:py-5">
                {(nuovi.data?.items.length ?? 0) > 0 && (
                  <div className="shrink-0">
                    <Coda titolo="Nuove nell'app" conto={nuovi.data!.items.length} vuoto="">
                      {nuovi.data!.items.map((n) => <RigaNuovo key={n.citizenId} n={n} onDone={() => { nuovi.reload(); reload(true); }} />)}
                    </Coda>
                    <div className="my-6 h-px bg-line" />
                  </div>
                )}
                <CodaBisogni items={data.needsYou} onDone={() => reload(true)} />
              </motion.section>
              <NotaContesto className="mt-6 shrink-0 lg:basso:mt-4" />
            </div>

            <div className="flex min-h-0 flex-col">
              <motion.section {...passo(4)} className="shrink-0" aria-label="Andamento">
                <div className="mb-5 flex items-center justify-between gap-4 lg:basso:mb-3">
                  <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Andamento</h2>
                  <Segmenti value={vista} onChange={setVista} options={[["adesioni", "Adesioni"], ["canali", "Canali"], ["barriere", "Barriere"]]} />
                </div>
                {/* Stessa altezza per le tre viste: cambiando vista la pagina non si sposta. */}
                <div className="h-[240px]">
                  <AnimatePresence mode="wait">
                    <motion.div key={vista} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve, ease: E.arrivo }} className="h-full">
                      {vista === "adesioni" && <TrendChart data={data.series} />}
                      {vista === "canali" && <ChannelBars data={data.channels} />}
                      {vista === "barriere" && <BarrierChart categories={data.barriers} byDistrict={data.barriersByDistrict} riempi />}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.section>
              <motion.div {...passo(5)} className="mt-8 flex min-h-0 flex-1 flex-col lg:basso:mt-5">
                <AidaAdesso />
              </motion.div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Quante righe di un elenco entrano per intero nel suo contenitore. Le altre restano montate ma invisibili,
 * così la misura non cambia mentre si aggiornano. Fuori dalla vista a colonne il contenitore cresce e le mostra tutte.
 */
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;
function useRigheCheEntrano<T extends HTMLElement>(chiave: string) {
  const ref = useRef<T>(null);
  const [n, setN] = useState(Infinity);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    const misura = () => {
      // offsetTop e offsetHeight ignorano le trasformazioni: le righe in animazione non falsano il conto.
      let k = 0;
      for (const c of Array.from(el.children) as HTMLElement[]) {
        if (c.offsetTop + c.offsetHeight > el.clientHeight + 0.5) break;
        k++;
      }
      setN(k);
    };
    misura();
    const ro = new ResizeObserver(misura);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chiave]);
  return [ref, n] as const;
}

function Coda({ titolo, conto, vuoto, link, children }: { titolo: string; conto: number; vuoto: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div>
      <TestaCoda titolo={titolo} conto={conto} link={link} />
      {conto === 0 ? <p className="py-3 text-[14px] text-ink-3">{vuoto}</p> : <ul className="divide-y divide-line">{children}</ul>}
    </div>
  );
}

function TestaCoda({ titolo, conto, link }: { titolo: string; conto: number; link?: { href: string; label: string } }) {
  return (
    <div className="mb-2 flex shrink-0 items-baseline justify-between">
      <h2 className="text-[15px] font-semibold">{titolo} {conto > 0 && <span className="ml-1 font-normal text-ink-3 tabular">{conto}</span>}</h2>
      {link && conto > 0 && <Link href={link.href} className="text-[13px] text-ink-3 hover:text-ink">{link.label}</Link>}
    </div>
  );
}

/** «Serve una persona»: occupa tutta l'altezza della scheda e mostra le richieste che ci stanno; le altre sono in Casi. */
function CodaBisogni({ items, onDone }: { items: Need[]; onDone: () => void }) {
  const mostrate = items.slice(0, 10);
  const [ref, entrano] = useRigheCheEntrano<HTMLUListElement>(mostrate.map((n) => n.id).join());
  const altre = items.length - Math.min(entrano, mostrate.length);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TestaCoda titolo="Serve una persona" conto={items.length} link={{ href: "/control/persone", label: "Apri Casi" }} />
      {items.length === 0 ? (
        <p className="py-3 text-[14px] text-ink-3">Nessuna richiesta aperta. Aida ti avvisa quando serve.</p>
      ) : (
        <ul ref={ref} className="relative min-h-0 flex-1 divide-y divide-line overflow-hidden">
          {mostrate.map((n, i) => <RigaBisogno key={`${n.kind}-${n.id}`} n={n} nascosta={i >= entrano} onDone={onDone} />)}
        </ul>
      )}
      {altre > 0 && (
        <Link href="/control/persone" className="mt-3 shrink-0 self-start text-[13px] text-ink-3 hover:text-ink">
          {altre === 1 ? "Un'altra richiesta in Casi" : `Altre ${altre} richieste in Casi`}
        </Link>
      )}
    </div>
  );
}

function RigaBisogno({ n, nascosta, onDone }: { n: Need; nascosta?: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      onDone();
    }
  };
  return (
    <motion.li layout className={cn("flex items-center gap-3.5 py-3", nascosta && "invisible")} aria-hidden={nascosta || undefined}>
      <span className={cn("mt-0.5 size-2 shrink-0 rounded-full", n.priority === "alta" ? "bg-crit" : "bg-persona")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] leading-snug">{n.text}</p>
        <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{n.quote ? <span className="italic">«{n.quote}» · </span> : null}{fmtAgo(n.at)}</p>
      </div>
      {busy ? (
        <Loader2 className="size-4 animate-spin text-ink-3" />
      ) : n.kind === "fatto" ? (
        <div className="flex gap-1.5">
          <Button size="sm" variant="soft" onClick={() => act(() => api(`/facts/${n.id}`, { json: { decision: "approve" } }))}>Sì</Button>
          <Button size="sm" variant="ghost" onClick={() => act(() => api(`/facts/${n.id}`, { json: { decision: "reject" } }))}>No</Button>
        </div>
      ) : n.kind === "proposta" ? (
        <Link href="/control/analisi?vista=barriere" className="text-[13px] font-medium text-accent hover:underline">Vedi</Link>
      ) : (
        <Link href="/control/persone" className="rounded-control px-2.5 py-1.5 text-[13px] font-medium text-accent hover:bg-calm">{n.sub === "irraggiungibile" ? "Scegli il volontario" : "Apri"}</Link>
      )}
    </motion.li>
  );
}

/** Persona che ha appena creato un account vuoto in Aida Personal (demo): un tocco e l'invito arriva sull'app. */
function RigaNuovo({ n, onDone }: { n: Nuovo; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | string>("idle");
  const invita = async () => {
    setState("busy");
    try {
      await api(`/control/nuovi/${n.citizenId}`, { method: "POST" });
      setState("sent");
      setTimeout(onDone, 1600);
    } catch (e) {
      setState((e as ApiError).message);
    }
  };
  const fatto = n.invited || state === "sent";
  return (
    <motion.li layout className="flex items-center gap-4 py-3">
      <FiloStato status="inviato" width={72} />
      <Link href={`/control/persone?persona=${n.citizenId}`} className="min-w-0 flex-1 hover:underline">
        <span className="block truncate text-[14.5px] font-medium">{n.name}</span>
        <span className="block truncate text-[12.5px] text-ink-3">{n.appointmentLabel ?? `Account creato nell'app ${fmtAgo(n.at)} · dimostrativo`}</span>
      </Link>
      <div className="flex w-28 justify-end">
        {fatto ? (
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ok"><Check className="size-4" />Invitata</motion.span>
        ) : state !== "idle" && state !== "busy" ? (
          <span className="text-right text-[12px] leading-tight text-persona-text">{state}</span>
        ) : (
          <Button size="sm" variant="secondary" disabled={state === "busy"} onClick={invita}>{state === "busy" && <Loader2 className="animate-spin" />}Invita</Button>
        )}
      </div>
    </motion.li>
  );
}

function AidaAdesso() {
  const { now, state, sentence } = usePresence();
  const t = useNow();
  const lavoro = useApi<{ attivo: boolean }>("/control/autopilota");
  useLiveRefresh(lavoro.reload, (e) => e.type === "autopilot.status");
  const attivo = lavoro.data?.attivo ?? false;
  const recenti = now?.recent.slice(0, 10) ?? [];
  const [ref, entrano] = useRigheCheEntrano<HTMLUListElement>(recenti.map((e) => e.id).join());
  return (
    <section aria-label="Aida adesso" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-4">
        <PresenzaAida state={state} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em]">{sentence}</p>
          <p className="text-[12.5px] text-ink-3 tabular">
            {now?.since && state === "comunicazione" ? fmtDuration(Math.max(0, Math.round((t - new Date(now.since).getTime()) / 1000))) : now?.lastAt ? `ultima attività ${fmtAgo(now.lastAt)}` : "pronta"}
          </p>
        </div>
        <Link href="/control/dal-vivo" className="shrink-0 text-[13.5px] font-medium text-accent hover:underline">Guarda dal vivo</Link>
      </div>
      {lavoro.data && (
        <p className="mt-5 flex shrink-0 items-start gap-2.5 rounded-control lg:basso:mt-3 bg-calm px-3 py-2.5 text-[13px] leading-snug text-ink-2">
          <span className="relative mt-[5px] grid size-2 shrink-0 place-items-center" aria-hidden>
            {attivo && <span className="absolute inset-0 rounded-full bg-thread motion-safe:animate-ping" />}
            <span className={cn("relative size-2 rounded-full", attivo ? "bg-thread" : "bg-ink-3/50")} />
          </span>
          <span>{attivo ? <><b className="font-semibold text-ink">Aida al lavoro.</b> Sceglie da sola chi contattare, con quale canale e a che ora, e ricorda cosa funziona.</> : <><b className="font-semibold text-ink">Contatti automatici in pausa.</b> Li riprendi da Dal vivo.</>}</span>
        </p>
      )}
      <ul ref={ref} className="relative mt-6 min-h-0 flex-1 space-y-3.5 overflow-hidden lg:basso:mt-4">
        <AnimatePresence initial={false}>
          {recenti.map((e, i) => (
            <motion.li key={e.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className={cn("flex gap-3 text-[13.5px] leading-snug", i >= entrano && "invisible")} aria-hidden={i >= entrano || undefined}>
              <span className="w-10 shrink-0 pt-px text-[12px] text-ink-3 tabular">{fmtTime(e.at)}</span>
              <span className="text-ink-2">{e.text.replace(/ · (telefonata )?simulat[ao].*$/i, "")}</span>
            </motion.li>
          ))}
        </AnimatePresence>
        {now && now.recent.length === 0 && <li className="text-[13.5px] leading-relaxed text-ink-3">Nessuna attività in questa sessione. Quando Aida chiama o qualcuno usa l&apos;app, lo vedi qui.</li>}
      </ul>
    </section>
  );
}
