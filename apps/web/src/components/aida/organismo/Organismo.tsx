"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Pitto, type NomePitto } from "../Pittogrammi";
import { PresenzaAida, type StatoAida } from "../PresenzaAida";
import { attraversamento, type Flusso, H, MEMBRANA, MODULI, MONDO_DX, MONDO_SX, NODI, type Nodo, persona, TRAMA, tratto, W, ZONE } from "./geometria";
import { Glifo } from "./Glifi";

const MENTA = "#B8D8C5";
const CORALLO = "#EF9C89";
const CRITICO = "#F08A80";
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
  className?: string;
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
function Etichetta({ testo, x, y, tono, delay, statico }: { testo: string; x: number; y: number; tono: string; delay: number; statico: boolean }) {
  const [finita, setFinita] = useState(false);
  if (finita) return null;
  return (
    <motion.g
      initial={{ opacity: statico ? 1 : 0 }}
      animate={statico ? { opacity: 1 } : { opacity: [0, 1, 1, 0] }}
      transition={statico ? { duration: 0.2 } : { duration: 3.2, delay: delay + 0.15, times: [0, 0.1, 0.8, 1] }}
      onAnimationComplete={() => { if (!statico) setFinita(true); }}
    >
      <rect x={x - (testo.length * 3.7 + 12)} y={y - 13} width={testo.length * 7.4 + 24} height={26} rx={13} fill="#0E2422" stroke={tono} strokeOpacity={0.5} />
      <text x={x} y={y + 4.5} textAnchor="middle" fill="#E6EFEB" fontSize={13} style={{ fontFamily: "var(--font-geist-sans)" }}>{testo}</text>
    </motion.g>
  );
}

function Traccia({ f, statico = false }: { f: Flusso; statico?: boolean }) {
  const reduce = useReducedMotion();
  const colore = f.bloccato ? CORALLO : f.tono === "persona" ? CORALLO : MENTA;
  const segmenti = f.percorso.slice(0, -1).map((a, i) => [a, f.percorso[i + 1]] as [Nodo, Nodo]);
  // l'etichetta sta sull'ultimo tratto interno all'organismo
  let iEt = segmenti.length - 1;
  while (iEt > 0 && (NODI[segmenti[iEt][1]].tipo !== "modulo" && NODI[segmenti[iEt][1]].tipo !== "centro" && NODI[segmenti[iEt][1]].tipo !== "membrana")) iEt--;
  return (
    <g>
      {segmenti.map(([a, b], i) => {
        const d = tratto(a, b);
        const delay = statico || reduce ? 0 : i * PASSO;
        const tonoSeg = f.bloccato || persona(a) || persona(b) ? CORALLO : colore;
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
            {!statico && !reduce && (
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
              <motion.circle cx={x.x} cy={x.y} fill="none" stroke={f.bloccato ? CORALLO : MENTA} strokeWidth={2} initial={{ r: 3, opacity: 0 }} animate={{ r: [3, 22], opacity: [0.95, 0] }} transition={{ duration: 0.9, delay: delay + DURATA * 0.45, ease: "easeOut" }} />
            )}
            {f.etichetta && i === iEt && (
              <Etichetta testo={f.etichetta} x={midX} y={midY} tono={tonoSeg} delay={delay} statico={statico} />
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
export function Organismo({ flussi, attivi, now, statoAida, selezionato, onSelect, evidenza, richieste = 0, inAttesa = [], errori = [], regole = [], className }: OrganismoProps) {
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
        <rect x={MEMBRANA.x} y={MEMBRANA.y} width={MEMBRANA.w} height={MEMBRANA.h} rx={MEMBRANA.r} fill="rgba(184,216,197,0.03)" stroke="rgba(184,216,197,0.07)" strokeWidth={14} />
        <motion.rect x={MEMBRANA.x} y={MEMBRANA.y} width={MEMBRANA.w} height={MEMBRANA.h} rx={MEMBRANA.r} fill="none" stroke={MENTA} strokeWidth={1.6} initial={false} animate={{ strokeOpacity: membranaCalda ? 0.85 : 0.32 }} transition={{ duration: 0.4 }} />
        {[...MONDO_SX, ...MONDO_DX].map((n) => {
          const sx = NODI[n].x < W / 2;
          return <line key={n} x1={NODI[n].x + (sx ? 40 : -40)} y1={NODI[n].y - 10} x2={sx ? MEMBRANA.x : MEMBRANA.x + MEMBRANA.w} y2={NODI[n].y - 10} stroke="rgba(184,216,197,0.16)" strokeWidth={1.2} strokeDasharray="2 7" strokeLinecap="round" />;
        })}
        {TRAMA.map(([a, b]) => <path key={a + b} d={tratto(a, b)} fill="none" stroke="rgba(184,216,197,0.085)" strokeWidth={1.2} />)}
        {ZONE.map((z) => <text key={z.nome} x={z.x} y={z.y} textAnchor="middle" fill="rgba(230,239,235,0.3)" fontSize={12.5} style={{ fontFamily: "var(--font-geist-sans)" }}>{z.nome}</text>)}
        <AnimatePresence>{flussi.map((f) => <Traccia key={f.id} f={f} />)}</AnimatePresence>
        {evidenza && <Traccia key={`ev-${evidenza.id}`} f={evidenza} statico />}
      </svg>

      {/* Guardian: la membrana ha un nome, non è un nodo */}
      <button type="button" onClick={() => onSelect?.("guardian")} style={{ ...pos("guardian"), fontSize: testo }} className={cn("absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full bg-night px-3 py-1 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-aida", membranaCalda || selezionato === "guardian" ? "text-[#B8D8C5]" : "text-[#B8D8C5]/70 hover:text-[#B8D8C5]")} aria-label="Guardian: la membrana di sicurezza">
        <Pitto name="scudo" size={Math.max(13, 16 * k)} />Guardian
      </button>

      {/* Aida al centro */}
      <button type="button" onClick={() => onSelect?.("aida")} style={pos("aida")} className="absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-aida" aria-label="Aida, orchestratore">
        <PresenzaAida state={statoAida} size={Math.max(34, 58 * k)} tone="notte" />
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
                background: on ? "#21504A" : "#15312E",
                border: `1.5px solid ${err ? CRITICO : on ? MENTA : selezionato === n ? "rgba(230,239,235,0.75)" : "rgba(184,216,197,0.22)"}`,
                boxShadow: on ? "0 0 0 7px rgba(184,216,197,0.10), 0 0 28px rgba(184,216,197,0.18)" : "none",
              }}
            >
              {attesa && <motion.span className="absolute -inset-[7px] rounded-[30%] border-[1.5px] border-dashed" style={{ borderColor: CORALLO }} animate={{ rotate: 360 }} transition={{ duration: 14, repeat: Infinity, ease: "linear" }} />}
              <span style={{ opacity: on ? 1 : 0.62 }}><Glifo nodo={n} attivo={on} colore={MENTA} size={cella * 0.56} /></span>
            </span>
            <span className="mt-1.5 whitespace-nowrap font-medium text-[#E6EFEB]/85 group-hover:text-white" style={{ fontSize: testo }}>
              {NODI[n].nome}
              {regole.includes(n) && <span className="ml-1.5 font-normal text-[#E6EFEB]/45">regole</span>}
            </span>
          </button>
        );
      })}

      {[...MONDO_SX, ...MONDO_DX].map((n) => {
        const on = caldo(n);
        const umano = NODI[n].tipo === "persona";
        const col = umano ? CORALLO : MENTA;
        return (
          <button key={n} type="button" onClick={() => onSelect?.(n)} style={{ ...pos(n), fontSize: testo, color: on ? col : umano ? "rgba(239,156,137,0.8)" : "rgba(230,239,235,0.62)" }} className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 outline-none transition-colors hover:text-white" aria-label={NODI[n].nome}>
            <span className="relative grid place-items-center rounded-full" style={{ width: cella * 0.62, height: cella * 0.62, background: on ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.045)" }}>
              <Pitto name={PITTO[n]!} size={cella * 0.34} />
              {n === "operatore" && richieste > 0 && (
                <motion.span key={richieste} initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="absolute -right-2 -top-2 grid min-w-5 place-items-center rounded-full px-1 font-semibold text-[#102927]" style={{ background: CORALLO, height: 20, fontSize: 11.5 }}>{richieste}</motion.span>
              )}
            </span>
            <span className="whitespace-nowrap font-medium">{NODI[n].nome}</span>
          </button>
        );
      })}
    </div>
  );
}
