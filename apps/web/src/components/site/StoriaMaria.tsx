"use client";
import { animate, motion, type MotionValue, useInView, useMotionValue, useReducedMotion, useScroll, useTransform } from "motion/react";
import { createContext, useContext, useEffect, useId, useRef } from "react";
import { Pitto } from "@/components/aida/Pittogrammi";
import { PresenzaAida } from "@/components/aida/PresenzaAida";
import { Tessera } from "@/components/aida/Tessera";
import { cn } from "@/lib/utils";
import { IPhoneFrame } from "./IPhoneFrame";
import { spirale, useMedia, useSize } from "./hooks";

/**
 * La storia di Maria: come funziona Aida, raccontato da un filo solo in cinque scene.
 * Su desktop la sezione resta fissata allo schermo e avanza con lo scorrimento;
 * su mobile, o con riduzione del movimento, le scene sono cinque blocchi in colonna.
 */
const W = 640;
const H = 520;
const TEAL = "var(--c-accent)";
const FILO = "var(--c-thread)";
const GRIGIO = "#7C958D";
const CORALLO = "var(--c-human)";

const FRASI = [
  "La lettera torna indietro.",
  "Aida chiama, sul telefono di casa.",
  "Sabato mattina, vicino a casa.",
  "Suo figlio lo sa subito.",
  "Qualcuno la accompagna.",
];

const Scala = createContext(1);

function useFase(p: MotionValue<number>, a: number, b: number) {
  return useTransform(p, [a, b], [0, 1], { clamp: true });
}

type Cubica = [number, number, number, number, number, number, number, number];
const punto = (c: Cubica, t: number) => {
  const u = 1 - t;
  return {
    x: u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
    y: u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7],
  };
};
const dCubica = (c: Cubica) => `M${c[0]},${c[1]} C${c[2]},${c[3]} ${c[4]},${c[5]} ${c[6]},${c[7]}`;

// ───────────── Tratti ─────────────
function Pieno({ d, t, color = TEAL, width = 2.5 }: { d: string; t: MotionValue<number>; color?: string; width?: number }) {
  const opacity = useTransform(t, [0, 0.02], [0, 1], { clamp: true });
  return <motion.path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" style={{ pathLength: t, opacity }} />;
}

function Tratteggio({ d, t, color = GRIGIO }: { d: string; t: MotionValue<number>; color?: string }) {
  const id = useId();
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
        <motion.path d={d} fill="none" stroke="#fff" strokeWidth={12} strokeLinecap="round" style={{ pathLength: t }} />
      </mask>
      <path d={d} fill="none" stroke={color} strokeWidth={2.25} strokeLinecap="round" strokeDasharray="2 8" mask={`url(#${id})`} />
    </>
  );
}

/** Palco di una scena: il disegno in SVG e, sopra, gli elementi HTML posizionati sulle stesse coordinate. */
function Palco({ children, sopra, className }: { children: React.ReactNode; sopra?: React.ReactNode; className?: string }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  return (
    <Scala.Provider value={w ? w / W : 1}>
      <div ref={ref} className={cn("relative w-full", className)} style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full overflow-visible" aria-hidden>
          {children}
        </svg>
        {w > 0 && sopra}
      </div>
    </Scala.Provider>
  );
}

function Sopra({ x, y, children, className }: { x: number; y: number; children: React.ReactNode; className?: string }) {
  const s = useContext(Scala);
  return (
    <div className={cn("absolute", className)} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, transform: `translate(-50%, -50%) scale(${s})` }}>
      {children}
    </div>
  );
}

// ───────────── Scena 1 · La lettera torna indietro ─────────────
const ANDATA: Cubica = [60, 270, 190, 270, 300, 200, 430, 222];
const RITORNO: Cubica = [430, 222, 360, 330, 230, 356, 96, 340];

function Scena1({ p }: { p: MotionValue<number> }) {
  const a = useFase(p, 0.05, 0.44);
  const b = useFase(p, 0.56, 0.95);
  const x = useTransform([a, b], ([va, vb]: number[]) => (vb > 0 ? punto(RITORNO, vb).x : punto(ANDATA, va).x));
  const y = useTransform([a, b], ([va, vb]: number[]) => (vb > 0 ? punto(RITORNO, vb).y : punto(ANDATA, va).y));
  const rotate = useTransform(b, [0, 0.25, 1], [0, -9, -6]);
  return (
    <Palco>
      <circle cx={60} cy={270} r={5.5} fill={TEAL} />
      <circle cx={566} cy={222} r={11} fill="var(--c-bg)" stroke="#B4C2BB" strokeWidth={2} />
      <Tratteggio d={dCubica(ANDATA)} t={a} />
      <Tratteggio d={dCubica(RITORNO)} t={b} />
      <motion.g style={{ x, y, rotate }}>
        <rect x={-58} y={-41} width={116} height={82} rx={15} fill="var(--c-surface)" stroke={TEAL} strokeWidth={2.5} />
        <path d="M-50,-30 L0,9 L50,-30" fill="none" stroke={TEAL} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>
    </Palco>
  );
}

// ───────────── Scena 2 · Aida chiama, sul telefono di casa ─────────────
const CAVO = spirale(150, 276, 444, 322, { quota: 0.78, raggio: 11, passo: 21 });

function Scena2({ p }: { p: MotionValue<number> }) {
  const cavo = useFase(p, 0.06, 0.5);
  const squillo = useTransform(p, [0.44, 0.48, 0.52, 0.56, 0.6], [0, -7, 6, -4, 0], { clamp: true });
  const q1 = useFase(p, 0.52, 0.64);
  const q2 = useFase(p, 0.7, 0.82);
  const y1 = useTransform(q1, [0, 1], [10, 0]);
  const y2 = useTransform(q2, [0, 1], [10, 0]);
  return (
    <Palco
      sopra={
        <>
          <Sopra x={104} y={276}>
            <PresenzaAida state="comunicazione" size={58} />
          </Sopra>
          <Sopra x={436} y={168}>
            <motion.p style={{ opacity: q1, y: y1 }} className="w-[360px] whitespace-nowrap text-right font-display text-[23px] font-semibold leading-tight tracking-[-0.02em] text-ink-2">
              «Sto bene, non ne ho bisogno»
            </motion.p>
          </Sopra>
          <Sopra x={226} y={392}>
            <motion.p style={{ opacity: q2, y: y2 }} className="w-[360px] whitespace-nowrap font-display text-[23px] font-semibold leading-tight tracking-[-0.02em] text-teal">
              «Serve proprio a chi sta bene»
            </motion.p>
          </Sopra>
        </>
      }
    >
      <Pieno d={CAVO} t={cavo} width={2.25} />
      {/* telefono fisso */}
      <rect x={440} y={282} width={132} height={76} rx={20} fill="var(--c-surface)" stroke={TEAL} strokeWidth={2.5} />
      <circle cx={506} cy={322} r={17} fill="none" stroke={TEAL} strokeWidth={2.5} />
      <circle cx={506} cy={322} r={3} fill={TEAL} />
      <motion.path
        d="M434,274 c0,-24 18,-32 32,-32 h80 c14,0 32,8 32,32 v5 c0,6 -4,9 -10,9 h-14 c-6,0 -10,-3 -10,-9 v-3 c0,-4 -3,-7 -8,-7 h-60 c-5,0 -8,3 -8,7 v3 c0,6 -4,9 -10,9 h-14 c-6,0 -10,-3 -10,-9 Z"
        fill="var(--c-surface)" stroke={TEAL} strokeWidth={2.5} strokeLinejoin="round"
        style={{ rotate: squillo, transformBox: "fill-box", transformOrigin: "center" }}
      />
    </Palco>
  );
}

// ───────────── Scena 3 · Sabato mattina, vicino a casa ─────────────
const MARTEDI = new Date("2026-12-15T10:00:00+01:00");
const SABATO = new Date("2026-12-05T10:30:00+01:00");

function Scena3({ p }: { p: MotionValue<number> }) {
  const pieno = useFase(p, 0.6, 0.92);
  const arrivo = useFase(p, 0.9, 0.97);
  const rA = useTransform(p, [0.32, 0.5], [0, 90], { clamp: true });
  const rB = useTransform(p, [0.5, 0.68], [-90, 0], { clamp: true });
  const oA = useTransform(p, [0.495, 0.5], [1, 0], { clamp: true });
  const oB = useTransform(p, [0.5, 0.505], [0, 1], { clamp: true });
  const ora = useFase(p, 0.66, 0.78);
  const yOra = useTransform(ora, [0, 1], [10, 0]);
  return (
    <Palco
      sopra={
        <>
          <Sopra x={300} y={262}>
            <div className="relative size-[150px]" style={{ perspective: 600 }}>
              <motion.div className="absolute inset-0 grid place-items-center" style={{ rotateY: rA, opacity: oA }}>
                <Tessera date={MARTEDI} size={132} tone="quiete" />
              </motion.div>
              <motion.div className="absolute inset-0 grid place-items-center" style={{ rotateY: rB, opacity: oB }}>
                <Tessera date={SABATO} size={132} />
              </motion.div>
            </div>
          </Sopra>
          <Sopra x={452} y={212}>
            <motion.p style={{ opacity: ora, y: yOra }} className="cifra text-[46px] font-bold leading-none text-teal">
              10:30
            </motion.p>
          </Sopra>
        </>
      }
    >
      <circle cx={44} cy={270} r={5.5} fill={TEAL} />
      <path d="M44,270 L590,270" fill="none" stroke={GRIGIO} strokeWidth={2.25} strokeLinecap="round" strokeDasharray="2 8" />
      <Pieno d="M44,270 L590,270" t={pieno} />
      <circle cx={596} cy={270} r={11} fill="var(--c-bg)" stroke="#B4C2BB" strokeWidth={2} />
      <motion.circle cx={596} cy={270} r={11} fill={TEAL} style={{ opacity: arrivo }} />
    </Palco>
  );
}

// ───────────── Scena 4 · Suo figlio lo sa subito ─────────────
function Scena4({ p }: { p: MotionValue<number> }) {
  const ramo = useFase(p, 0.1, 0.5);
  const telefono = useFase(p, 0.34, 0.62);
  const yTel = useTransform(telefono, [0, 1], [36, 0]);
  const impulso = useFase(p, 0.48, 0.56);
  return (
    <Palco
      sopra={
        <Sopra x={500} y={258}>
          <motion.div style={{ opacity: telefono, y: yTel }}>
            <IPhoneFrame src="/mockups/oggi-luca-maria.png" alt="L'app di Luca mostra il nuovo appuntamento di Maria" className="w-[188px]" />
          </motion.div>
        </Sopra>
      }
    >
      <circle cx={44} cy={340} r={5.5} fill={TEAL} />
      <path d="M44,340 L236,340" fill="none" stroke={TEAL} strokeWidth={2.5} strokeLinecap="round" />
      <path d="M236,340 C320,340 330,470 420,470 L610,470" fill="none" stroke={FILO} strokeWidth={2.25} strokeLinecap="round" strokeOpacity={0.55} />
      <Pieno d="M236,340 C316,340 322,226 396,226" t={ramo} />
      <motion.circle cx={396} cy={226} r={7} fill="var(--c-aida)" stroke={TEAL} strokeWidth={2} style={{ opacity: impulso, scale: impulso, transformBox: "fill-box", transformOrigin: "center" }} />
    </Palco>
  );
}

// ───────────── Scena 5 · Qualcuno la accompagna ─────────────
function Scena5({ p }: { p: MotionValue<number> }) {
  const persona = useFase(p, 0.04, 0.18);
  const corallo = useFase(p, 0.14, 0.7);
  const arrivo = useFase(p, 0.72, 0.84);
  const onda = useFase(p, 0.8, 0.96);
  const raggioOnda = useTransform(onda, [0, 1], [17, 38]);
  const opacitaOnda = useTransform(onda, [0, 0.2, 1], [0, 0.7, 0]);
  const scritta = useFase(p, 0.84, 0.95);
  return (
    <Palco
      sopra={
        <>
          <Sopra x={150} y={136}>
            <motion.span style={{ opacity: persona, scale: persona }} className="grid size-[68px] place-items-center rounded-full bg-persona-soft text-persona-text">
              <Pitto name="persona" size={32} />
            </motion.span>
          </Sopra>
          <Sopra x={540} y={352}>
            <motion.p style={{ opacity: scritta }} className="whitespace-nowrap text-[17px] font-medium text-teal-ink">
              Maria si presenta
            </motion.p>
          </Sopra>
        </>
      }
    >
      <circle cx={44} cy={300} r={5.5} fill={TEAL} />
      <path d="M44,300 C220,300 400,300 548,300" fill="none" stroke={TEAL} strokeWidth={2.5} strokeLinecap="round" />
      <Pieno d="M150,174 C150,252 250,291 340,292 C420,293 490,293 548,293" t={corallo} color={CORALLO} width={3} />
      <circle cx={566} cy={297} r={17} fill="var(--c-bg)" stroke="#B4C2BB" strokeWidth={2} />
      <motion.circle cx={566} cy={297} r={raggioOnda} fill="none" stroke={TEAL} strokeWidth={2} style={{ opacity: opacitaOnda }} />
      <motion.circle cx={566} cy={297} r={17} fill={TEAL} style={{ opacity: arrivo, scale: arrivo, transformBox: "fill-box", transformOrigin: "center" }} />
    </Palco>
  );
}

const SCENE = [Scena1, Scena2, Scena3, Scena4, Scena5];
const SEG = 1 / SCENE.length;

// ───────────── Versione fissata allo schermo ─────────────
function Livello({ k, g }: { k: number; g: MotionValue<number> }) {
  const Scena = SCENE[k];
  const p = useTransform(g, [k * SEG + 0.012, (k + 1) * SEG - 0.022], [0, 1], { clamp: true });
  const ultimo = k === SCENE.length - 1;
  const opacity = useTransform(
    g,
    k === 0 ? [0, SEG - 0.02, SEG] : ultimo ? [k * SEG, k * SEG + 0.02, 1] : [k * SEG, k * SEG + 0.02, (k + 1) * SEG - 0.02, (k + 1) * SEG],
    k === 0 ? [1, 1, 0] : ultimo ? [0, 1, 1] : [0, 1, 1, 0],
    { clamp: true },
  );
  return (
    <motion.div className="absolute inset-0" style={{ opacity }}>
      <Scena p={p} />
    </motion.div>
  );
}

function Frase({ k, g }: { k: number; g: MotionValue<number> }) {
  const ultimo = k === FRASI.length - 1;
  const opacity = useTransform(
    g,
    k === 0 ? [0, SEG - 0.025, SEG - 0.005] : ultimo ? [k * SEG + 0.005, k * SEG + 0.03, 1] : [k * SEG + 0.005, k * SEG + 0.03, (k + 1) * SEG - 0.025, (k + 1) * SEG - 0.005],
    k === 0 ? [1, 1, 0] : ultimo ? [0, 1, 1] : [0, 1, 1, 0],
    { clamp: true },
  );
  const y = useTransform(g, [k * SEG, k * SEG + 0.03, (k + 1) * SEG - 0.025, (k + 1) * SEG], k === 0 ? [0, 0, 0, -14] : [14, 0, 0, ultimo ? 0 : -14], { clamp: true });
  return (
    <motion.p className="site-title absolute inset-x-0 top-0 text-[clamp(34px,4.3vw,62px)] text-teal-ink" style={{ opacity, y }}>
      {FRASI[k]}
    </motion.p>
  );
}

function Avanzamento({ g: globale }: { g: MotionValue<number> }) {
  const xs = [6, 59, 112, 165, 218];
  // ogni nodo si accende quando comincia la sua scena
  const g = useTransform(globale, [0, 0.2, 0.4, 0.6, 0.8], [0, 0.25, 0.5, 0.75, 1], { clamp: true });
  return (
    <svg width={224} height={14} viewBox="0 0 224 14" className="mt-10" aria-hidden>
      <line x1={6} y1={7} x2={218} y2={7} stroke="#B4C2BB" strokeWidth={2} strokeDasharray="2 6" strokeLinecap="round" />
      <motion.line x1={6} y1={7} x2={218} y2={7} stroke={TEAL} strokeWidth={2} strokeLinecap="round" style={{ pathLength: g }} />
      {xs.map((x, k) => (
        <Nodo key={k} x={x} k={k} g={g} />
      ))}
    </svg>
  );
}
function Nodo({ x, k, g }: { x: number; k: number; g: MotionValue<number> }) {
  const opacity = useTransform(g, [k * 0.25 - 0.01, k * 0.25], [0, 1], { clamp: true });
  return (
    <>
      <circle cx={x} cy={7} r={4} fill="var(--c-bg)" stroke="#B4C2BB" strokeWidth={1.5} />
      <motion.circle cx={x} cy={7} r={4.5} fill={TEAL} style={{ opacity: k === 0 ? 1 : opacity }} />
    </>
  );
}

function Fissata() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  return (
    <div ref={ref} className="h-[520vh]">
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden pt-16">
        <div className="site-wrap grid w-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-16">
          <div>
            <p className="text-[14px] text-ink-3">Una storia dimostrativa, con dati sintetici</p>
            <div className="relative mt-6 h-[3.4em] text-[clamp(34px,4.3vw,62px)]">
              {FRASI.map((_, k) => (
                <Frase key={k} k={k} g={scrollYProgress} />
              ))}
            </div>
            <Avanzamento g={scrollYProgress} />
          </div>
          <div className="relative mx-auto" style={{ aspectRatio: `${W} / ${H}`, width: `min(100%, 720px, calc(74svh * ${W} / ${H}))` }}>
            {SCENE.map((_, k) => (
              <Livello key={k} k={k} g={scrollYProgress} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────────── Versione in colonna (mobile, riduzione del movimento) ─────────────
function Blocco({ k, fermo }: { k: number; fermo: boolean }) {
  const Scena = SCENE[k];
  const ref = useRef<HTMLDivElement>(null);
  const visto = useInView(ref, { once: true, amount: 0.55 });
  const p = useMotionValue(fermo ? 1 : 0);
  useEffect(() => {
    if (fermo) {
      p.set(1);
      return;
    }
    if (!visto) return;
    const c = animate(p, 1, { duration: 2.6, ease: "easeInOut" });
    return () => c.stop();
  }, [visto, fermo, p]);
  return (
    <div ref={ref} className="py-10 first:pt-0 last:pb-0">
      <p className="site-title text-[32px] text-teal-ink md:text-[44px]">{FRASI[k]}</p>
      <div className="mx-auto mt-6 max-w-[560px]">
        <Scena p={p} />
      </div>
    </div>
  );
}

export function StoriaMaria() {
  const reduce = useReducedMotion();
  const largo = useMedia("(min-width: 1024px)", true);
  const fissata = largo && !reduce;
  return (
    <section id="come-funziona" className="site-anchor relative" aria-label="Come funziona: la storia di Maria">
      {fissata ? (
        <Fissata />
      ) : (
        <div className="site-wrap pb-8 pt-24 md:pb-16">
          <p className="mb-10 text-[14px] text-ink-3">Una storia dimostrativa, con dati sintetici</p>
          {SCENE.map((_, k) => (
            <Blocco key={k} k={k} fermo={Boolean(reduce)} />
          ))}
        </div>
      )}
    </section>
  );
}
