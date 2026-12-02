"use client";
import { ChevronDown, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { D, E, S } from "@/components/aida/motion";
import { type Flusso, NODI, type Nodo, persona } from "@/components/aida/organismo/geometria";
import { Glifo } from "@/components/aida/organismo/Glifi";
import { Organismo, type Pacchetto } from "@/components/aida/organismo/Organismo";
import { useUser } from "@/components/control/Shell";
import { api, useApi } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtAgo, fmtDuration, fmtTime } from "@/lib/format";
import { type LiveEvent, useLive, useLiveRefresh } from "@/lib/live";
import { flussoDaEvento, frasePulita } from "@/lib/organismo";
import { usePresence } from "@/lib/presence";
import { cn } from "@/lib/utils";

interface Agent { key: string; name: string; functions: string[]; consumes: string[]; produces: string[]; usesLanguageModel: boolean; opsCount: number; errorCount: number; blocked: number; humanRequests: number; lastActivityAt: string | null; events: { id: number; summary: string; createdAt: string }[]; recentTasks: { id: string; kind: string; status: string; startedAt: string }[] }
interface Sessione { id: string; startedAt: string; events: number; label: string; simulated: boolean }
type Raw = LiveEvent & { created_at?: string; actor_kind?: string; correlation_id?: string | null };

const CHIAVE: Partial<Record<Nodo, string>> = { aida: "orchestrator", voice: "voice", outreach: "outreach", navigator: "navigator", scheduling: "scheduling", community: "community", memory: "memory", insight: "insight", guardian: "guardian" };
const DA_AGENTE: Record<string, Nodo> = { orchestrator: "aida", voice: "voice", outreach: "outreach", navigator: "navigator", scheduling: "scheduling", community: "community", memory: "memory", insight: "insight", guardian: "guardian" };
const norm = (e: Raw): LiveEvent => ({ ...e, id: Number(e.id), createdAt: e.createdAt ?? e.created_at ?? new Date().toISOString(), actorKind: e.actorKind ?? e.actor_kind ?? "agent", correlationId: e.correlationId ?? e.correlation_id ?? null });
const PASSO_MS = 550;

export default function DalVivo() {
  const { onEvent, onPulse, connected } = useLive();
  const { now: presenza, state, sentence } = usePresence();
  const now = useNow();
  const [flussi, setFlussi] = useState<Flusso[]>([]);
  const [attivi, setAttivi] = useState<Partial<Record<Nodo, number>>>({});
  const [errori, setErrori] = useState<Nodo[]>([]);
  const [storia, setStoria] = useState<Flusso[]>([]);
  const [evidenza, setEvidenza] = useState<Flusso | null>(null);
  const [dettaglio, setDettaglio] = useState<Flusso | null>(null);
  const [sel, setSel] = useState<Nodo | null>(null);
  const [modo, setModo] = useState<"vivo" | "rivedi">("vivo");
  const [sessioni, setSessioni] = useState<Sessione[]>([]);
  const [sessione, setSessione] = useState<Sessione | null>(null);
  const [passi, setPassi] = useState<Flusso[]>([]);
  const [indice, setIndice] = useState(0);
  const [play, setPlay] = useState(false);
  const [pacchetti, setPacchetti] = useState<Pacchetto[]>([]);
  const [ops, setOps] = useState<number[]>([]);
  const [arrivi, setArrivi] = useState<{ n: Nodo; t: number }[]>([]);
  const seq = useRef(0);
  const striscia = useRef<HTMLOListElement>(null);
  const modoRef = useRef(modo);
  useEffect(() => {
    modoRef.current = modo;
  }, [modo]);

  /** Un pacchetto per ogni passaggio: parte dal nodo che chiede e arriva a quello che esegue. */
  const spedisci = useCallback((lista: Omit<Pacchetto, "id">[]) => {
    if (lista.length === 0) return;
    const nuovi = lista.map((k) => ({ ...k, id: `k${++seq.current}` }));
    const ids = new Set(nuovi.map((k) => k.id));
    setPacchetti((l) => [...l.slice(-70), ...nuovi]);
    if (modoRef.current === "vivo") {
      setOps((l) => [...l.filter((t) => Date.now() - t < 60000), ...nuovi.map(() => Date.now())]);
      setArrivi((l) => [...l.filter((x) => Date.now() - x.t < 60000), ...nuovi.map((k) => ({ n: k.a, t: Date.now() }))]);
    }
    const fine = Math.max(...lista.map((k) => k.ritardo ?? 0)) + 2;
    setTimeout(() => setPacchetti((l) => l.filter((k) => !ids.has(k.id))), fine * 1000);
  }, []);

  /** Fa partire un flusso nell'organismo: i moduli si accendono nell'ordine in cui l'impulso li raggiunge. */
  const accendi = useCallback((f: Flusso) => {
    const id = `${f.id}-${++seq.current}`;
    setFlussi((l) => [...l.slice(-18), { ...f, id }]);
    spedisci(f.percorso.slice(0, -1).map((a, i) => {
      const b = f.percorso[i + 1];
      return { da: a, a: b, tono: f.bloccato ? "errore" : f.tono === "persona" || persona(a) || persona(b) ? "persona" : "aida", ritardo: (i * PASSO_MS) / 1000, durata: PASSO_MS / 1000 };
    }));
    f.percorso.forEach((n, i) => setTimeout(() => setAttivi((a) => ({ ...a, [n]: Date.now() })), i * PASSO_MS));
    if (f.percorso.some((n) => ["telefono", "sms", "app", "operatore", "associazione", "gestionale"].includes(n))) setTimeout(() => setAttivi((a) => ({ ...a, guardian: Date.now() })), PASSO_MS * 0.6);
    setTimeout(() => setFlussi((l) => l.filter((x) => x.id !== id)), 21000);
  }, [spedisci]);

  // storico reale di questa sessione di lavoro (senza animazione)
  useEffect(() => {
    api<{ items: Raw[] }>("/events?limit=80").then((r) => {
      const fl = r.items.map(norm).filter((e) => e.origin !== "synthetic").map(flussoDaEvento).filter(Boolean) as Flusso[];
      setStoria(fl.reverse().slice(-40));
    });
    api<{ items: Sessione[] }>("/events/sessions").then((r) => setSessioni(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    const offE = onEvent((e) => {
      const f = flussoDaEvento(e);
      if (!f) return;
      setStoria((l) => [...l.slice(-39), f]);
      if (modoRef.current === "vivo") accendi(f);
      if (e.type === "call.ended") api<{ items: Sessione[] }>("/events/sessions").then((r) => setSessioni(r.items)).catch(() => {});
    });
    const offP = onPulse((p) => {
      if (modoRef.current !== "vivo") return;
      const n = DA_AGENTE[p.agent];
      if (!n) return;
      // ogni compito di un modulo è un pacchetto: da chi lo chiede a chi lo esegue (e indietro, se fallisce)
      const da = DA_AGENTE[p.from ?? "orchestrator"] ?? "aida";
      if (p.status === "working" && da !== n) spedisci([{ da, a: n, tono: "aida" }]);
      if (p.status === "error") spedisci([{ da: n, a: da === n ? "aida" : da, tono: "errore" }]);
      if (p.status === "error") {
        setErrori((l) => [...l, n]);
        setTimeout(() => setErrori((l) => l.filter((x) => x !== n)), 8000);
      } else setAttivi((a) => ({ ...a, [n]: Date.now() }));
    });
    return () => {
      offE();
      offP();
    };
  }, [onEvent, onPulse, accendi, spedisci]);

  useEffect(() => {
    const el = striscia.current;
    if (!el) return;
    if (modoRef.current === "rivedi") el.querySelector<HTMLElement>("[data-attuale='true']")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    else el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
  }, [storia.length, indice, modo]);

  // ── Rivedi: riproduzione di eventi reali registrati ──
  const apri = useCallback(async (s: Sessione) => {
    setSessione(s);
    setModo("rivedi");
    setFlussi([]);
    const r = await api<{ items: Raw[] }>(`/events?correlation=${s.id}&limit=300`);
    const fl = r.items.map(norm).sort((a, b) => a.id - b.id).map(flussoDaEvento).filter(Boolean) as Flusso[];
    setPassi(fl);
    setIndice(0);
    setPlay(true);
  }, []);
  useEffect(() => {
    if (modo !== "rivedi" || !play) return;
    if (indice >= passi.length) return;
    const t = setTimeout(() => {
      accendi(passi[indice]);
      setIndice((i) => i + 1);
    }, indice === 0 ? 400 : 1500);
    return () => clearTimeout(t);
  }, [modo, play, indice, passi, accendi]);
  const finito = modo === "rivedi" && passi.length > 0 && indice >= passi.length;
  const vai = (i: number) => {
    const k = Math.max(0, Math.min(passi.length - 1, i));
    setPlay(false);
    setFlussi([]);
    accendi(passi[k]);
    setIndice(k + 1);
  };

  const lista = modo === "vivo" ? storia : passi;
  const corrente = modo === "rivedi" ? indice - 1 : lista.length - 1;
  const frase = modo === "rivedi" && sessione ? `Stai rivedendo: ${frasePulita(sessione.label)}` : sentence === "In ascolto" ? "In ascolto." : `${sentence}.`;
  const sotto =
    modo === "rivedi" && sessione
      ? `Eventi reali registrati alle ${fmtTime(sessione.startedAt)}${sessione.simulated ? " · canale simulato" : ""} · passo ${Math.min(indice, passi.length)} di ${passi.length}`
      : presenza?.since && state === "comunicazione"
        ? `${fmtDuration(Math.max(0, Math.round((now - new Date(presenza.since).getTime()) / 1000)))} · telefonata su canale simulato`
        : presenza?.lastAt
          ? `Ultima attività ${fmtAgo(presenza.lastAt)}`
          : "Quando Aida lavora, qui vedi i moduli che si attivano e come collaborano.";

  return (
    <div className="relative flex h-dvh min-h-[560px] flex-col overflow-hidden bg-night text-[#E6EFEB]">
      <header className="flex flex-wrap items-start justify-between gap-4 px-10 pt-9">
        <div className="min-w-0">
          <AnimatePresence mode="wait">
            <motion.h1 key={frase} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: D.media, ease: E.arrivo }} className="font-display text-[28px] font-semibold leading-tight tracking-[-0.03em]">
              {frase}
            </motion.h1>
          </AnimatePresence>
          <p className="mt-1 text-[13.5px] text-[#E6EFEB]/55 tabular">{sotto}</p>
        </div>
        <div className="flex items-center gap-3">
          {modo === "vivo" && <Traffico n={ops.filter((t) => now - t < 60000).length} />}
          <AlLavoro />
          <div className="inline-flex rounded-control bg-white/[0.06] p-1 text-[13.5px]" role="tablist">
            <button role="tab" aria-selected={modo === "vivo"} onClick={() => { setModo("vivo"); setFlussi([]); setPlay(false); }} className={cn("flex h-8 items-center gap-2 rounded-[7px] px-3", modo === "vivo" ? "bg-white/[0.12] font-medium" : "text-[#E6EFEB]/60 hover:text-white")}>
              <span className={cn("size-1.5 rounded-full", connected ? "bg-[#B8D8C5]" : "bg-white/30")} />Dal vivo
            </button>
            <Rivedi sessioni={sessioni} attiva={modo === "rivedi"} onPick={apri} />
          </div>
        </div>
      </header>

      {/* La rete si adatta allo spazio tra intestazione e sequenza: entra sempre nello schermo, senza scorrere. */}
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-2">
        <Organismo
          className="max-w-[min(1160px,calc((100dvh-240px)*1.875))]"
          flussi={flussi}
          attivi={attivi}
          now={now}
          statoAida={modo === "rivedi" ? (finito ? "completamento" : play ? "elaborazione" : "riposo") : state}
          selezionato={sel}
          onSelect={(n) => setSel((s) => (s === n ? null : n))}
          evidenza={evidenza}
          richieste={presenza?.needsYou ?? 0}
          errori={errori}
          pacchetti={pacchetti}
          carico={modo === "vivo" ? arrivi.reduce<Partial<Record<Nodo, number>>>((acc, x) => (now - x.t < 60000 ? { ...acc, [x.n]: (acc[x.n] ?? 0) + 1 } : acc), {}) : undefined}
        />
      </div>

      <footer className="border-t border-white/[0.08] px-10 pb-6 pt-4">
        <div className="mb-2.5 flex items-center justify-between gap-4 text-[12.5px] text-[#E6EFEB]/50">
          <span>{modo === "rivedi" ? "Sequenza della sessione" : "Sequenza delle operazioni · solo eventi reali di questa sessione di lavoro"}</span>
          {modo === "rivedi" && (
            <span className="flex items-center gap-1">
              <button onClick={() => vai(indice - 2)} className="grid size-8 place-items-center rounded-control hover:bg-white/10" aria-label="Passo precedente"><SkipBack className="size-4" /></button>
              <button onClick={() => (finito ? (setIndice(0), setFlussi([]), setPlay(true)) : setPlay((p) => !p))} className="grid size-8 place-items-center rounded-control bg-white/10 hover:bg-white/20" aria-label={play && !finito ? "Pausa" : "Riproduci"}>{play && !finito ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
              <button onClick={() => vai(indice)} className="grid size-8 place-items-center rounded-control hover:bg-white/10" aria-label="Passo successivo"><SkipForward className="size-4" /></button>
            </span>
          )}
        </div>
        <AnimatePresence>
          {dettaglio && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} className="mb-3 flex items-start gap-3 rounded-sheet bg-white/[0.06] px-4 py-3 text-[13.5px]">
              <div className="min-w-0 flex-1">
                <p className="leading-snug">{dettaglio.testo ? frasePulita(dettaglio.testo) : dettaglio.etichetta}</p>
                <p className="mt-0.5 text-[12px] text-[#E6EFEB]/50">{dettaglio.ora ? fmtTime(dettaglio.ora) : ""} · {dettaglio.percorso.map((n) => NODI[n].nome).join(" ▸ ")} · {dettaglio.origine === "simulated" ? "canale simulato" : dettaglio.origine === "synthetic" ? "storico sintetico" : "evento reale"}</p>
              </div>
              <button onClick={() => setDettaglio(null)} className="text-[#E6EFEB]/50 hover:text-white" aria-label="Chiudi"><X className="size-4" /></button>
            </motion.div>
          )}
        </AnimatePresence>
        <ol ref={striscia} className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {lista.length === 0 && <li className="py-2 text-[13.5px] text-[#E6EFEB]/45">{modo === "vivo" ? "Nessuna operazione ancora: Aida sta scegliendo chi contattare. Puoi anche rivedere una sessione registrata." : "Caricamento…"}</li>}
          {lista.map((f, i) => {
            const attuale = i === corrente;
            const futuro = modo === "rivedi" && i > corrente;
            return (
              <motion.li key={`${f.id}-${i}`} initial={modo === "vivo" ? { opacity: 0, x: 12 } : false} animate={{ opacity: 1, x: 0 }} transition={S.morbida} className="shrink-0" data-attuale={attuale}>
                <button
                  onMouseEnter={() => setEvidenza(f)}
                  onMouseLeave={() => setEvidenza(null)}
                  onFocus={() => setEvidenza(f)}
                  onBlur={() => setEvidenza(null)}
                  onClick={() => (modo === "rivedi" ? vai(i) : setDettaglio(f))}
                  className={cn("flex h-11 items-center gap-2 rounded-control px-3 text-left text-[12.5px] transition-colors", attuale ? "bg-white/[0.13] text-white" : futuro ? "text-[#E6EFEB]/35 hover:bg-white/[0.06]" : "text-[#E6EFEB]/70 hover:bg-white/[0.08]")}
                >
                  <span className={cn("size-1.5 shrink-0 rounded-full", f.bloccato || f.tono === "persona" ? "bg-[#EF9C89]" : "bg-[#B8D8C5]", futuro && "opacity-40")} />
                  <span className="whitespace-nowrap">
                    <span className="tabular opacity-60">{f.ora ? fmtTime(f.ora) : ""}</span>{" "}
                    {f.etichetta ?? f.percorso.map((n) => NODI[n].nome).join(" ▸ ")}
                  </span>
                </button>
              </motion.li>
            );
          })}
        </ol>
      </footer>

      <AnimatePresence>{sel && <Pannello key={sel} nodo={sel} caldo={now - (attivi[sel] ?? 0) < 2600} onClose={() => setSel(null)} />}</AnimatePresence>
    </div>
  );
}

/** Quante operazioni sono passate nella rete nell'ultimo minuto. */
function Traffico({ n }: { n: number }) {
  return (
    <span className="flex items-baseline gap-1.5 text-[13px] text-[#E6EFEB]/55" aria-live="off">
      <span className="cifra text-[15px] font-semibold text-[#E6EFEB]">{n}</span>
      {n === 1 ? "operazione" : "operazioni"} nell&apos;ultimo minuto
    </span>
  );
}

/** Aida al lavoro: i contatti automatici. L'ente può metterli in pausa e riprenderli. */
function AlLavoro() {
  const user = useUser();
  const { data, reload } = useApi<{ attivo: boolean }>("/control/autopilota");
  useLiveRefresh(reload, (e) => e.type === "autopilot.status");
  const [busy, setBusy] = useState(false);
  const puo = user.role === "institutional_operator" || user.role === "administrator";
  if (!data) return null;
  const cambia = async () => {
    setBusy(true);
    try {
      await api("/control/autopilota", { json: { attivo: !data.attivo } });
      await reload(true);
    } finally {
      setBusy(false);
    }
  };
  const punto = (
    <span className="relative grid size-2.5 place-items-center" aria-hidden>
      {data.attivo && <span className="absolute inset-0 rounded-full bg-[#B8D8C5] motion-safe:animate-ping" />}
      <span className={cn("relative size-2 rounded-full", data.attivo ? "bg-[#B8D8C5]" : "bg-white/35")} />
    </span>
  );
  if (!puo) return <span className="flex h-10 items-center gap-2 px-2 text-[13.5px] text-[#E6EFEB]/70">{punto}{data.attivo ? "Aida al lavoro" : "Aida in pausa"}</span>;
  return (
    <button onClick={cambia} disabled={busy} aria-pressed={data.attivo} title={data.attivo ? "Metti in pausa i contatti automatici" : "Riprendi i contatti automatici"} className="flex h-10 items-center gap-2 rounded-control bg-white/[0.06] px-3 text-[13.5px] transition-colors hover:bg-white/[0.12] disabled:opacity-60">
      {punto}
      <span className="font-medium">{data.attivo ? "Aida al lavoro" : "Aida in pausa"}</span>
      <span className="text-[#E6EFEB]/50">{data.attivo ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}</span>
    </button>
  );
}

function Rivedi({ sessioni, attiva, onPick }: { sessioni: Sessione[]; attiva: boolean; onPick: (s: Sessione) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button role="tab" aria-selected={attiva} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn("flex h-8 items-center gap-1.5 rounded-[7px] px-3", attiva ? "bg-white/[0.12] font-medium" : "text-[#E6EFEB]/60 hover:text-white")}>
        Rivedi<ChevronDown className="size-3.5" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} className="absolute right-0 top-10 z-30 w-[340px] rounded-sheet bg-[#16332F] p-1.5 text-[13.5px] shadow-sopra">
            {sessioni.length === 0 && <li className="px-3 py-3 text-[#E6EFEB]/60">Nessuna sessione registrata. Dopo una telefonata la trovi qui.</li>}
            {sessioni.map((s) => (
              <li key={s.id}>
                <button onClick={() => { setOpen(false); onPick(s); }} className="w-full rounded-control px-3 py-2 text-left hover:bg-white/[0.08]">
                  <span className="block truncate">{frasePulita(s.label)}</span>
                  <span className="block text-[12px] text-[#E6EFEB]/50">{fmtTime(s.startedAt)} · {s.events} operazioni{s.simulated ? " · canale simulato" : ""}</span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

const MONDO: Partial<Record<Nodo, { testo: string; link?: { href: string; label: string } }>> = {
  telefono: { testo: "Le telefonate di Aida, anche verso i telefoni fissi. Nel prototipo il canale è simulato: nessun numero viene composto." },
  sms: { testo: "SMS con un link personale per confermare o cambiare data senza accesso. Nel prototipo gli SMS sono simulati." },
  app: { testo: "Aida Personal, l'app del cittadino e dei suoi delegati. Ogni modifica chiede una conferma esplicita." },
  associazione: { testo: "Le associazioni collegate ricevono le richieste di aiuto, e solo ciò che la persona ha scelto di condividere.", link: { href: "/control/persone", label: "Apri Casi" } },
  gestionale: { testo: "Il gestionale dell'ente riceve un avviso a ogni conferma, spostamento o disdetta.", link: { href: "/gestionale-simulato", label: "Apri il gestionale simulato" } },
};

function Pannello({ nodo, caldo, onClose }: { nodo: Nodo; caldo: boolean; onClose: () => void }) {
  const { data } = useApi<{ items: Agent[] }>(CHIAVE[nodo] ? "/agents" : null);
  const richieste = useApi<{ items: { id: string; reason: string; status: string; created_at: string; first_name: string | null; last_name: string | null }[] }>(nodo === "operatore" ? "/interventions" : null);
  const [tecnico, setTecnico] = useState(false);
  const a = useMemo(() => data?.items.find((x) => x.key === CHIAVE[nodo]), [data, nodo]);
  const info = NODI[nodo];
  return (
    <motion.aside initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida} className="absolute bottom-0 right-0 top-0 z-20 w-[360px] overflow-y-auto bg-[#14302D] px-7 pb-8 pt-8 shadow-sopra" aria-label={info.nome}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {info.tipo === "modulo" && <span className="grid size-11 place-items-center rounded-[26%] bg-[#21504A]"><Glifo nodo={nodo} attivo={caldo} colore="#B8D8C5" size={26} /></span>}
          <div>
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">{info.nome}</h2>
            <p className="text-[12.5px] text-[#E6EFEB]/55">{info.tipo === "membrana" ? "la membrana di sicurezza" : info.tipo === "centro" ? "orchestratore" : info.tipo === "modulo" ? (caldo ? "al lavoro" : "a riposo") : info.tipo === "persona" ? "persone" : "fuori dall'organismo"}</p>
          </div>
        </div>
        <button onClick={onClose} className="grid size-8 place-items-center rounded-control text-[#E6EFEB]/60 hover:bg-white/10 hover:text-white" aria-label="Chiudi"><X className="size-4" /></button>
      </div>

      {info.fa && <p className="mt-6 text-[15px] leading-relaxed">{info.fa}</p>}
      {info.nonFa && <p className="mt-2 text-[14px] leading-relaxed text-[#E6EFEB]/60">{info.nonFa}</p>}
      {MONDO[nodo] && (
        <>
          <p className="mt-6 text-[15px] leading-relaxed">{MONDO[nodo]!.testo}</p>
          {MONDO[nodo]!.link && <Link href={MONDO[nodo]!.link!.href} className="mt-3 inline-block text-[14px] font-medium text-[#B8D8C5] hover:underline">{MONDO[nodo]!.link!.label}</Link>}
        </>
      )}

      {nodo === "operatore" && (
        <div className="mt-6">
          <p className="text-[15px] leading-relaxed">Quando serve una decisione umana, Aida la passa a un operatore: una richiamata, un fatto da confermare, una persona da affidare ai volontari.</p>
          <p className="mb-2 mt-6 text-[13px] font-semibold">Richieste aperte</p>
          <ul className="space-y-3 text-[13.5px]">
            {richieste.data?.items.filter((r) => r.status !== "done").slice(0, 5).map((r) => (
              <li key={r.id} className="flex gap-2.5 leading-snug"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#EF9C89]" /><span>{r.first_name ? <b className="font-medium">{r.first_name} {r.last_name}: </b> : null}<span className="text-[#E6EFEB]/75">{r.reason}</span></span></li>
            ))}
            {richieste.data && richieste.data.items.filter((r) => r.status !== "done").length === 0 && <li className="text-[#E6EFEB]/60">Nessuna richiesta aperta.</li>}
          </ul>
          <Link href="/control/persone" className="mt-4 inline-block text-[14px] font-medium text-[#B8D8C5] hover:underline">Apri Casi</Link>
        </div>
      )}

      {a && (
        <>
          <p className="mb-2 mt-7 text-[13px] font-semibold">Ultime operazioni</p>
          <ul className="space-y-2.5 text-[13.5px]">
            {a.events.length === 0 && a.recentTasks.length === 0 && <li className="text-[#E6EFEB]/60">Nessuna in questa sessione di lavoro.</li>}
            {a.events.slice(0, 4).map((e) => <li key={e.id} className="leading-snug text-[#E6EFEB]/80">{frasePulita(e.summary)} <span className="text-[#E6EFEB]/45">· {fmtAgo(e.createdAt)}</span></li>)}
          </ul>
          <button onClick={() => setTecnico((t) => !t)} aria-expanded={tecnico} className="mt-7 inline-flex items-center gap-1 text-[13px] font-medium text-[#B8D8C5]">Dettagli tecnici<ChevronDown className={cn("size-3.5 transition-transform", tecnico && "rotate-180")} /></button>
          <AnimatePresence initial={false}>
            {tecnico && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="overflow-hidden text-[12.5px]">
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[["operazioni", a.opsCount], ["bloccate", a.blocked], ["errori", a.errorCount]].map(([l, v]) => <div key={l as string} className="rounded-control bg-white/[0.06] py-2"><dd className="text-[17px] font-semibold tabular">{v as number}</dd><dt className="text-[#E6EFEB]/50">{l as string}</dt></div>)}
                </dl>
                <p className="mt-3 text-[#E6EFEB]/50">{a.usesLanguageModel ? "Usa il modello linguistico, con motore a regole di riserva." : "Solo regole deterministiche."}</p>
                <p className="mb-1 mt-3 text-[#E6EFEB]/50">Funzioni</p>
                <p className="flex flex-wrap gap-1.5">{a.functions.map((f) => <code key={f} className="rounded bg-white/[0.07] px-1.5 py-0.5">{f}</code>)}</p>
                <p className="mb-1 mt-3 text-[#E6EFEB]/50">Eventi ricevuti → prodotti</p>
                <p className="leading-relaxed text-[#E6EFEB]/75">{a.consumes.join(", ")} → {a.produces.join(", ")}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </motion.aside>
  );
}
