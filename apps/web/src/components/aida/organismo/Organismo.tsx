"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Pitto, type NomePitto } from "../Pittogrammi";
import { PresenzaAida, type StatoAida } from "../PresenzaAida";
import { attraversamento, type Flusso, H, MEMBRANA, MODULI, MONDO_DX, MONDO_SX, NODI, type Nodo, persona, TRAMA, tratto, W, ZONE } from "./geometria";
import { Glifo } from "./Glifi";

/**
 * Due toni: "notte" (gestionale, fondo scuro: il valore di sempre) e "giorno" (sito, fondo avorio).
 * Stessi segni del filo: menta = Aida, corallo = una persona; cambia solo il contrasto.
 */
const TONI = {
  notte: {
    menta: "#B8D8C5", corallo: "#EF9C89", critico: "#F08A80",
    etFondo: "#0E2422", etTesto: "#E6EFEB",
    membranaFondo: "rgba(184,216,197,0.03)", membranaAlone: "rgba(184,216,197,0.07)",
    mondo: "rgba(184,216,197,0.16)", trama: "rgba(184,216,197,0.085)", zona: "rgba(230,239,235,0.3)",
    guardian: "bg-night", guardianOn: "text-[#B8D8C5]", guardianOff: "text-[#B8D8C5]/70 hover:text-[#B8D8C5]", anello: "focus-visible:ring-aida",
    presenza: "notte" as const,
    cellaOn: "#21504A", cellaOff: "#15312E", bordoSel: "rgba(230,239,235,0.75)", bordoOff: "rgba(184,216,197,0.22)",
    alone: "0 0 0 7px rgba(184,216,197,0.10), 0 0 28px rgba(184,216,197,0.18)", aloneOff: "none",
    nome: "text-[#E6EFEB]/85 group-hover:text-white", regole: "text-[#E6EFEB]/45",
    fuoriUmano: "rgba(239,156,137,0.8)", fuori: "rgba(230,239,235,0.62)", fuoriHover: "hover:text-white",
    discoOn: "rgba(255,255,255,0.10)", discoOff: "rgba(255,255,255,0.045)", contaTesto: "#102927",
  },
  giorno: {
    menta: "#3E8C79", corallo: "#E07A62", critico: "#B9433A",
    etFondo: "#FFFFFF", etTesto: "#102927",
    membranaFondo: "rgba(98,157,140,0.05)", membranaAlone: "rgba(98,157,140,0.12)",
    mondo: "rgba(33,78,75,0.26)", trama: "rgba(33,78,75,0.12)", zona: "rgba(16,41,39,0.42)",
    guardian: "bg-white shadow-[0_1px_2px_rgba(16,41,39,0.08)]", guardianOn: "text-[#2F6B63]", guardianOff: "text-[#2F6B63]/75 hover:text-[#2F6B63]", anello: "focus-visible:ring-thread",
    presenza: "chiaro" as const,
    cellaOn: "#DCEDE3", cellaOff: "#F7FAF8", bordoSel: "#214E4B", bordoOff: "rgba(33,78,75,0.16)",
    alone: "0 0 0 7px rgba(98,157,140,0.14), 0 12px 28px -14px rgba(33,78,75,0.45)", aloneOff: "0 1px 2px rgba(16,41,39,0.06)",
    nome: "text-ink/80 group-hover:text-ink", regole: "text-ink-3",
    fuoriUmano: "#B5573F", fuori: "#435855", fuoriHover: "hover:text-ink",
    discoOn: "rgba(33,78,75,0.10)", discoOff: "rgba(255,255,255,0.75)", contaTesto: "#FFFFFF",
  },
};
type Tono = keyof typeof TONI;
type Palette = (typeof TONI)[Tono];
const PITTO: Partial<Record<Nodo, NomePitto>> = { telefono: "telefono", sms: "messaggio", app: "app", operatore: "persona", associazione: "mano", gestionale: "gestionale" };

export interface OrganismoProps {
  flussi: Flusso[];
  /** ultimo istante di attività per nodo (millisecondi) */
  attivi: Partial<Record<Nodo, number>>;
  now: number;
  statoAida: StatoAida;
  selezionato?: Nodo | null;
  onSelect?: (n: Nodo) => void;
  /** flusso da riaccendere per intero (passaggio sulla sequenza) */
  evidenza?: Flusso | null;
  richieste?: number;
  inAttesa?: Nodo[];
  errori?: Nodo[];
  regole?: Nodo[];
  /** "notte" (predefinito, gestionale) o "giorno" (fondo chiaro del sito) */
  tono?: Tono;
  /**
   * Vista "rete": ogni operazione viaggia come un piccolo pacchetto lungo i collegamenti.
   * Se presente, i pacchetti sostituiscono l'impulso tondo dei flussi e la rete dei collegamenti resta disegnata.
   */
  pacchetti?: Pacchetto[];
  className?: string;
}

/** Un'operazione che viaggia da un nodo a un altro (una chiamata di modulo, un messaggio, un esito). */
export interface Pacchetto {
  id: string;
  da: Nodo;
  a: Nodo;
  tono: "aida" | "persona" | "errore";
  /** secondi prima della partenza */
  ritardo?: number;
  /** secondi di viaggio; senza, dipende dalla lunghezza del collegamento */
  durata?: number;
}

/** Collegamenti con il mondo esterno, disegnati nella vista rete: chi parla con chi fuori dall'organismo. */
const CAVI: [Nodo, Nodo][] = [["telefono", "voice"], ["sms", "outreach"], ["app", "navigator"], ["operatore", "aida"], ["associazione", "community"], ["gestionale", "scheduling"], ["aida", "guardian"]];
const VELOCITA = 360;
/** Raggio dell'anello d'arrivo: appena fuori dal segno del nodo, che sta sopra la tela. */
const ARRIVO: Record<string, number> = { centro: 33, modulo: 38, canale: 25, persona: 25, sistema: 25, membrana: 16 };

function PacchettoSvg({ k, p }: { k: Pacchetto; p: Palette }) {
  const pt = punti(k.da, k.a);
  let len = 0;
  for (let i = 1; i < pt.xs.length; i++) len += Math.hypot(pt.xs[i] - pt.xs[i - 1], pt.ys[i] - pt.ys[i - 1]);
  const durata = k.durata ?? Math.min(1.3, Math.max(0.5, len / VELOCITA));
  const colore = k.tono === "errore" ? p.critico : k.tono === "persona" ? p.corallo : p.menta;
  const A = NODI[k.da];
  const B = NODI[k.a];
  const ang = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
  const delay = k.ritardo ?? 0;
  const r = ARRIVO[B.tipo] ?? 24;
  return (
    <g>
      <motion.g
        initial={{ x: pt.xs[0], y: pt.ys[0], opacity: 0 }}
        animate={{ x: pt.xs, y: pt.ys, opacity: [0, 1, 1, 0] }}
        transition={{ duration: durata, delay, ease: "linear", opacity: { duration: durata, delay, times: [0, 0.12, 0.88, 1] } }}
      >
        <rect x={-24} y={-1.25} width={17} height={2.5} rx={1.25} fill={colore} opacity={0.3} transform={`rotate(${ang})`} />
        <rect x={-7} y={-4.5} width={14} height={9} rx={2.6} fill={colore} transform={`rotate(${ang})`} style={{ filter: `drop-shadow(0 0 6px ${colore})` }} />
      </motion.g>
      <motion.circle cx={B.x} cy={B.y} fill="none" stroke={colore} strokeWidth={1.5} initial={{ r, opacity: 0 }} animate={{ r: [r, r + 12], opacity: [0.75, 0] }} transition={{ duration: 0.65, delay: delay + durata * 0.92, ease: "easeOut" }} />
    </g>
  );
}

/** Punti lungo un tratto, per far correre l'impulso senza dipendere da funzioni CSS poco supportate. */
function punti(a: Nodo, b: Nodo): { xs: number[]; ys: number[] } {
  const d = tratto(a, b);
  const A = NODI[a];
  const B = NODI[b];
  const q = d.match(/Q([\d.]+),([\d.]+)/);
  if (!q) return { xs: [A.x, B.x], ys: [A.y, B.y] };
  const cx = Number(q[1]);
  const cy = Number(q[2]);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    xs.push((1 - t) ** 2 * A.x + 2 * (1 - t) * t * cx + t * t * B.x);
    ys.push((1 - t) ** 2 * A.y + 2 * (1 - t) * t * cy + t * t * B.y);
  }
  return { xs, ys };
}

const PASSO = 0.55;
const DURATA = 0.62;

/** Etichetta di un flusso: compare, resta poco più di due secondi e poi esce anche dal DOM. */
function Etichetta({ testo, x, y, tono, delay, statico, p }: { testo: string; x: number; y: number; tono: string; delay: number; statico: boolean; p: Palette }) {
  const [finita, setFinita] = useState(false);
  if (finita) return null;
  return (
    <motion.g
      initial={{ opacity: statico ? 1 : 0 }}
      animate={statico ? { opacity: 1 } : { opacity: [0, 1, 1, 0] }}
      transition={statico ? { duration: 0.2 } : { duration: 3.2, delay: delay + 0.15, times: [0, 0.1, 0.8, 1] }}
      onAnimationComplete={() => { if (!statico) setFinita(true); }}
    >
      <rect x={x - (testo.length * 3.7 + 12)} y={y - 13} width={testo.length * 7.4 + 24} height={26} rx={13} fill={p.etFondo} stroke={tono} strokeOpacity={0.5} />
      <text x={x} y={y + 4.5} textAnchor="middle" fill={p.etTesto} fontSize={13} style={{ fontFamily: "var(--font-testo)" }}>{testo}</text>
    </motion.g>
  );
}

function Traccia({ f, statico = false, impulso = true, p }: { f: Flusso; statico?: boolean; impulso?: boolean; p: Palette }) {
  const reduce = useReducedMotion();
  const colore = f.bloccato ? p.corallo : f.tono === "persona" ? p.corallo : p.menta;
  const segmenti = f.percorso.slice(0, -1).map((a, i) => [a, f.percorso[i + 1]] as [Nodo, Nodo]);
  // l'etichetta sta sull'ultimo tratto interno all'organismo
  let iEt = segmenti.length - 1;
  while (iEt > 0 && (NODI[segmenti[iEt][1]].tipo !== "modulo" && NODI[segmenti[iEt][1]].tipo !== "centro" && NODI[segmenti[iEt][1]].tipo !== "membrana")) iEt--;
  return (
    <g>
      {segmenti.map(([a, b], i) => {
        const d = tratto(a, b);
        const delay = statico || reduce ? 0 : i * PASSO;
        const tonoSeg = f.bloccato || persona(a) || persona(b) ? p.corallo : colore;
        const pt = punti(a, b);
        const x = attraversamento(a, b);
        const mx = pt.xs[Math.floor(pt.xs.length / 2)] ?? (NODI[a].x + NODI[b].x) / 2;
        const my = pt.ys[Math.floor(pt.ys.length / 2)] ?? (NODI[a].y + NODI[b].y) / 2;
        const midX = pt.xs.length === 2 ? (pt.xs[0] + pt.xs[1]) / 2 : mx;
        const midY = pt.ys.length === 2 ? (pt.ys[0] + pt.ys[1]) / 2 : my;
        return (
          <g key={i}>
            <motion.path
              d={d}
              fill="none"
              stroke={tonoSeg}
              strokeWidth={2.2}
              strokeLinecap="round"
              initial={statico || reduce ? { pathLength: 1, opacity: 0.95 } : { pathLength: 0, opacity: 1 }}
              animate={statico ? { pathLength: 1, opacity: 0.95 } : { pathLength: 1, opacity: [1, 0.55, 0] }}
              transition={statico ? { duration: 0.2 } : { pathLength: { duration: DURATA, delay, ease: [0.2, 0.8, 0.2, 1] }, opacity: { duration: 20, delay, times: [0, 0.12, 1], ease: "linear" } }}
            />
            {!statico && !reduce && impulso && (
              <motion.circle
                r={5.5}
                fill={tonoSeg}
                style={{ filter: `drop-shadow(0 0 6px ${tonoSeg})` }}
                initial={{ cx: pt.xs[0], cy: pt.ys[0], opacity: 0 }}
                animate={{ cx: pt.xs, cy: pt.ys, opacity: [0, 1, 1, 0] }}
                transition={{ duration: DURATA, delay, ease: "linear", opacity: { duration: DURATA, delay, times: [0, 0.1, 0.85, 1] } }}
              />
            )}
            {x && !statico && (
              <motion.circle cx={x.x} cy={x.y} fill="none" stroke={f.bloccato ? p.corallo : p.menta} strokeWidth={2} initial={{ r: 3, opacity: 0 }} animate={{ r: [3, 22], opacity: [0.95, 0] }} transition={{ duration: 0.9, delay: delay + DURATA * 0.45, ease: "easeOut" }} />
            )}
            {f.etichetta && i === iEt && (
              <Etichetta testo={f.etichetta} x={midX} y={midY} tono={tonoSeg} delay={delay} statico={statico} p={p} />
            )}
          </g>
        );
      })}
    </g>
  );
}

/**
 * L'organismo: Aida al centro, i moduli in tre zone, il Guardian come membrana, il mondo fuori.
 * Componente di sola presentazione: i flussi arrivano da eventi reali (gestionale) o dal copione dimostrativo (sito).
 */
export function Organismo({ flussi, attivi, now, statoAida, selezionato, onSelect, evidenza, richieste = 0, inAttesa = [], errori = [], regole = [], tono = "notte", pacchetti, className }: OrganismoProps) {
  const p = TONI[tono];
  const reduce = useReducedMotion();
  const rete = pacchetti !== undefined;
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const caldo = (n: Nodo) => now - (attivi[n] ?? 0) < 2600;
  const pos = (n: Nodo) => ({ left: `${(NODI[n].x / W) * 100}%`, top: `${(NODI[n].y / H) * 100}%` });
  const cella = Math.max(40, 68 * k);
  const testo = Math.max(10.5, 13 * k);
  const membranaCalda = caldo("guardian");

  return (
    <div ref={ref} className={cn("relative w-full select-none", className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden>
        <rect x={MEMBRANA.x} y={MEMBRANA.y} width={MEMBRANA.w} height={MEMBRANA.h} rx={MEMBRANA.r} fill={p.membranaFondo} stroke={p.membranaAlone} strokeWidth={14} />
        <motion.rect x={MEMBRANA.x} y={MEMBRANA.y} width={MEMBRANA.w} height={MEMBRANA.h} rx={MEMBRANA.r} fill="none" stroke={p.menta} strokeWidth={1.6} initial={false} animate={{ strokeOpacity: membranaCalda ? 0.85 : 0.32 }} transition={{ duration: 0.4 }} />
        {rete
          ? CAVI.map(([a, b]) => <path key={a + b} d={tratto(a, b)} fill="none" stroke={p.mondo} strokeWidth={1.1} strokeDasharray="1 5" strokeLinecap="round" />)
          : [...MONDO_SX, ...MONDO_DX].map((n) => {
              const sx = NODI[n].x < W / 2;
              return <line key={n} x1={NODI[n].x + (sx ? 40 : -40)} y1={NODI[n].y - 10} x2={sx ? MEMBRANA.x : MEMBRANA.x + MEMBRANA.w} y2={NODI[n].y - 10} stroke={p.mondo} strokeWidth={1.2} strokeDasharray="2 7" strokeLinecap="round" />;
            })}
        {TRAMA.map(([a, b]) => <path key={a + b} d={tratto(a, b)} fill="none" stroke={p.trama} strokeWidth={rete ? 1.4 : 1.2} />)}
        {ZONE.map((z) => <text key={z.nome} x={z.x} y={z.y} textAnchor="middle" fill={p.zona} fontSize={12.5} style={{ fontFamily: "var(--font-testo)" }}>{z.nome}</text>)}
        <AnimatePresence>{flussi.map((f) => <Traccia key={f.id} f={f} p={p} impulso={!rete} />)}</AnimatePresence>
        {evidenza && <Traccia key={`ev-${evidenza.id}`} f={evidenza} statico p={p} />}
        {rete && !reduce && pacchetti.map((k) => <PacchettoSvg key={k.id} k={k} p={p} />)}
      </svg>

      {/* Guardian: la membrana ha un nome, non è un nodo */}
      <button type="button" onClick={() => onSelect?.("guardian")} style={{ ...pos("guardian"), fontSize: testo }} className={cn("absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 py-1 font-medium outline-none transition-colors focus-visible:ring-2", p.guardian, p.anello, membranaCalda || selezionato === "guardian" ? p.guardianOn : p.guardianOff)} aria-label="Guardian: la membrana di sicurezza">
        <Pitto name="scudo" size={Math.max(13, 16 * k)} />Guardian
      </button>

      {/* Aida al centro */}
      <button type="button" onClick={() => onSelect?.("aida")} style={pos("aida")} className={cn("absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2", p.anello)} aria-label="Aida, orchestratore">
        <PresenzaAida state={statoAida} size={Math.max(34, 58 * k)} tone={p.presenza} />
      </button>

      {MODULI.map((n, i) => {
        const on = caldo(n);
        const attesa = inAttesa.includes(n);
        const err = errori.includes(n);
        return (
          <button key={n} type="button" onClick={() => onSelect?.(n)} style={pos(n)} className="group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center outline-none" aria-label={`${NODI[n].nome}${on ? ", al lavoro" : ""}`} aria-pressed={selezionato === n}>
            <span
              className={cn("relative grid place-items-center transition-[background,box-shadow,border-color] duration-300", !on && "motion-safe:animate-[filo-respiro_4s_ease-in-out_infinite]")}
              style={{
                width: cella,
                height: cella,
                borderRadius: cella * 0.26,
                animationDelay: `${i * 0.37}s`,
                background: on ? p.cellaOn : p.cellaOff,
                border: `1.5px solid ${err ? p.critico : on ? p.menta : selezionato === n ? p.bordoSel : p.bordoOff}`,
                boxShadow: on ? p.alone : p.aloneOff,
              }}
            >
              {attesa && <motion.span className="absolute -inset-[7px] rounded-[30%] border-[1.5px] border-dashed" style={{ borderColor: p.corallo }} animate={{ rotate: 360 }} transition={{ duration: 14, repeat: Infinity, ease: "linear" }} />}
              <span style={{ opacity: on ? 1 : 0.62 }}><Glifo nodo={n} attivo={on} colore={p.menta} size={cella * 0.56} /></span>
            </span>
            <span className={cn("mt-1.5 whitespace-nowrap font-medium", p.nome)} style={{ fontSize: testo }}>
              {NODI[n].nome}
              {regole.includes(n) && <span className={cn("ml-1.5 font-normal", p.regole)}>regole</span>}
            </span>
          </button>
        );
      })}

      {[...MONDO_SX, ...MONDO_DX].map((n) => {
        const on = caldo(n);
        const umano = NODI[n].tipo === "persona";
        const col = umano ? p.corallo : p.menta;
        return (
          <button key={n} type="button" onClick={() => onSelect?.(n)} style={{ ...pos(n), fontSize: testo, color: on ? col : umano ? p.fuoriUmano : p.fuori }} className={cn("absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 outline-none transition-colors", p.fuoriHover)} aria-label={NODI[n].nome}>
            <span className="relative grid place-items-center rounded-full" style={{ width: cella * 0.62, height: cella * 0.62, background: on ? p.discoOn : p.discoOff }}>
              <Pitto name={PITTO[n]!} size={cella * 0.34} />
              {n === "operatore" && richieste > 0 && (
                <motion.span key={richieste} initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="absolute -right-2 -top-2 grid min-w-5 place-items-center rounded-full px-1 font-semibold" style={{ color: p.contaTesto, background: p.corallo, height: 20, fontSize: 11.5 }}>{richieste}</motion.span>
              )}
            </span>
            <span className="whitespace-nowrap font-medium">{NODI[n].nome}</span>
          </button>
        );
      })}
    </div>
  );
}
