"use client";
import { Check, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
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
interface Ready { invitationId: string; citizenId: string; name: string; sub: string; status: string; letterReturned: boolean; channel: string; headline: string; demo: string | null }
interface Nuovo { citizenId: string; name: string; at: string; invited: boolean; appointmentLabel: string | null }
interface Overview {
  scope: { label: string };
  kpis: { sent: number; reached: number; confirmed: number; presented: number };
  toReach: number;
  needsYou: Need[];
  readyToContact: { items: Ready[]; ready: number; sampled: number };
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
    <div className="mx-auto w-full max-w-[1180px] px-10 pb-8 pt-9">
      <div className="flex items-center justify-between gap-4 text-[14px] text-ink-3">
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
          <section className="mt-6" aria-label="Stato delle campagne">
            <motion.h1 {...passo(0)} className="font-display text-[40px] font-semibold leading-[1.14] tracking-[-0.035em]">
              <Link href="/control/persone?bucket=da_raggiungere" className="group">
                <Cifra value={data.toReach} className="text-accent" /> persone <span className="underline-offset-[6px] group-hover:underline">non sono ancora state raggiunte</span>.
              </Link>
            </motion.h1>
            <motion.p {...passo(1)} className="mt-1 font-display text-[40px] font-semibold leading-[1.14] tracking-[-0.035em] text-ink-3">
              <Cifra value={data.kpis.confirmed} className="text-ink" /> appuntamenti sono confermati.
            </motion.p>
            <motion.div {...passo(2)} className="mt-10">
              <FiloCampagna
                total={data.kpis.sent}
                tappe={[
                  { key: "presentate", label: "presentate", value: data.kpis.presented },
                  { key: "confermate", label: "confermate", value: data.kpis.confirmed },
                  { key: "raggiunte", label: "raggiunte", value: data.kpis.reached },
                ]}
              />
            </motion.div>
          </section>

          <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
            <motion.section {...passo(3)} className="rounded-sheet bg-surface px-7 py-6 shadow-xs">
              {(nuovi.data?.items.length ?? 0) > 0 && (
                <>
                  <Coda titolo="Nuove nell'app" conto={nuovi.data!.items.length} vuoto="">
                    {nuovi.data!.items.map((n) => <RigaNuovo key={n.citizenId} n={n} onDone={() => { nuovi.reload(); reload(true); }} />)}
                  </Coda>
                  <div className="my-6 h-px bg-line" />
                </>
              )}
              <Coda titolo="Serve una persona" conto={data.needsYou.length} vuoto="Nessuna richiesta aperta. Aida ti avvisa quando serve.">
                {data.needsYou.slice(0, 6).map((n) => <RigaBisogno key={`${n.kind}-${n.id}`} n={n} onDone={() => reload(true)} />)}
              </Coda>
              <div className="my-6 h-px bg-line" />
              <Coda titolo="Pronte per un contatto" conto={data.readyToContact.items.length} vuoto="Nessun contatto consigliato in questo momento." link={{ href: "/control/persone?bucket=da_raggiungere", label: "Vedi tutte" }}>
                {data.readyToContact.items.map((r) => <RigaContatto key={r.invitationId} r={r} onDone={() => reload(true)} />)}
              </Coda>
            </motion.section>
            <motion.div {...passo(4)}>
              <AidaAdesso />
            </motion.div>
          </div>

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
          <NotaContesto />
        </>
      )}
    </div>
  );
}

function Coda({ titolo, conto, vuoto, link, children }: { titolo: string; conto: number; vuoto: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{titolo} {conto > 0 && <span className="ml-1 font-normal text-ink-3 tabular">{conto}</span>}</h2>
        {link && conto > 0 && <Link href={link.href} className="text-[13px] text-ink-3 hover:text-ink">{link.label}</Link>}
      </div>
      {conto === 0 ? <p className="py-3 text-[14px] text-ink-3">{vuoto}</p> : <ul className="divide-y divide-line">{children}</ul>}
    </div>
  );
}

function RigaBisogno({ n, onDone }: { n: Need; onDone: () => void }) {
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
    <motion.li layout className="flex items-center gap-3.5 py-3">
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
        <div className="flex items-center gap-1.5">
          {n.citizenId && <Link href={`/control/persone?persona=${n.citizenId}`} className="rounded-control px-2.5 py-1.5 text-[13px] font-medium text-accent hover:bg-calm">{n.sub === "richiamata" ? "Richiama" : "Apri"}</Link>}
          <Button size="sm" variant="ghost" onClick={() => act(() => api(`/interventions/${n.id}`, { json: { resolution: n.sub === "irraggiungibile" ? "Affidata ai volontari" : "Gestita dall'operatore" } }))}>
            {n.sub === "irraggiungibile" ? "Affida ai volontari" : "Fatto"}
          </Button>
        </div>
      )}
    </motion.li>
  );
}

function RigaContatto({ r, onDone }: { r: Ready; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | string>("idle");
  const sms = async () => {
    setState("busy");
    try {
      const res = await api<{ sent: boolean; reason?: string }>(`/invitations/${r.invitationId}/sms`, { json: {} });
      setState(res.sent ? "sent" : res.reason ?? "Non inviato");
      setTimeout(onDone, 1600);
    } catch (e) {
      setState((e as ApiError).message);
    }
  };
  return (
    <motion.li layout className="flex items-center gap-4 py-3">
      <FiloStato status={r.status} width={72} />
      <Link href={`/control/persone?persona=${r.citizenId}`} className="min-w-0 flex-1 hover:underline">
        <span className="block truncate text-[14.5px] font-medium">{r.name}</span>
        <span className="block truncate text-[12.5px] text-ink-3">{r.sub}{r.letterReturned ? " · lettera tornata indietro" : ""}</span>
      </Link>
      <span className="hidden w-52 truncate text-[13.5px] text-ink-2 md:block">{r.headline}</span>
      <div className="flex w-28 justify-end">
        {state === "sent" ? (
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ok"><Check className="size-4" />Inviato</motion.span>
        ) : state !== "idle" && state !== "busy" ? (
          <span className="text-right text-[12px] leading-tight text-persona-text">{state}</span>
        ) : r.channel === "sms" ? (
          <Button size="sm" variant="secondary" disabled={state === "busy"} onClick={sms}>{state === "busy" && <Loader2 className="animate-spin" />}Invia SMS</Button>
        ) : r.channel === "voce" ? (
          <Link href={`/control/persone?persona=${r.citizenId}&chiama=1`} className="inline-flex h-8 items-center rounded-sm bg-accent px-3 text-[13px] font-medium text-accent-contrast shadow-xs hover:bg-teal-deep">Chiama</Link>
        ) : (
          <Link href={`/control/persone?persona=${r.citizenId}`} className="text-[13px] font-medium text-accent hover:underline">Apri</Link>
        )}
      </div>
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
  return (
    <section aria-label="Aida adesso">
      <div className="flex items-center gap-4">
        <PresenzaAida state={state} size={44} />
        <div className="min-w-0">
          <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em]">{sentence}</p>
          <p className="text-[12.5px] text-ink-3 tabular">
            {now?.since && state === "comunicazione" ? fmtDuration(Math.max(0, Math.round((t - new Date(now.since).getTime()) / 1000))) : now?.lastAt ? `ultima attività ${fmtAgo(now.lastAt)}` : "pronta"}
          </p>
        </div>
      </div>
      <ul className="mt-6 space-y-3.5">
        <AnimatePresence initial={false}>
          {now?.recent.slice(0, 5).map((e) => (
            <motion.li key={e.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="flex gap-3 text-[13.5px] leading-snug">
              <span className="w-10 shrink-0 pt-px text-[12px] text-ink-3 tabular">{fmtTime(e.at)}</span>
              <span className="text-ink-2">{e.text.replace(/ · (telefonata )?simulat[ao].*$/i, "")}</span>
            </motion.li>
          ))}
        </AnimatePresence>
        {now && now.recent.length === 0 && <li className="text-[13.5px] leading-relaxed text-ink-3">Nessuna attività in questa sessione. Quando Aida chiama o qualcuno usa l&apos;app, lo vedi qui.</li>}
      </ul>
      <Link href="/control/dal-vivo" className="mt-5 inline-block text-[13.5px] font-medium text-accent hover:underline">Guarda Aida dal vivo</Link>
    </section>
  );
}
