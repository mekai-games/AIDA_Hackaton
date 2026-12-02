"use client";
import { AnimatePresence, motion, type MotionValue, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { D, E } from "@/components/aida/motion";
import { cn } from "@/lib/utils";
import { seme, useSize } from "./hooks";

/**
 * Il problema, in un grafico solo: cento fili, cento donne invitate.
 * Scorrendo, 42 si interrompono (adesione alla mammografia: 58 su 100), poi altri 14 (screening cervicale: 44).
 * Dati: Osservatorio Nazionale Screening, adesione 2025.
 */
const RIGHE = 100;
// Due "tasche" di fili interrotti: lasciano a destra lo spazio per le annotazioni.
const PASSO_1 = [...range(13, 35), ...range(55, 75)]; // 42 fili
const PASSO_2 = [...range(35, 42), ...range(75, 82)]; // altri 14

function range(a: number, b: number) {
  return Array.from({ length: b - a }, (_, i) => a + i);
}

interface Riga { cut: number | null; t: number }

function righe(): Riga[] {
  const rnd = seme(2025);
  const out: Riga[] = Array.from({ length: RIGHE }, () => ({ cut: null, t: 0 }));
  const mescola = (xs: number[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  mescola(PASSO_1).forEach((r, k) => (out[r] = { cut: 0.26 + rnd() * 0.2, t: 0.07 + (k / PASSO_1.length) * 0.34 }));
  mescola(PASSO_2).forEach((r, k) => (out[r] = { cut: 0.26 + rnd() * 0.2, t: 0.58 + (k / PASSO_2.length) * 0.26 }));
  return out;
}

function Linea({ y, w, riga, p }: { y: number; w: number; riga: Riga; p: MotionValue<number> }) {
  const cut = riga.cut ?? 1;
  const t = riga.t;
  const offset = useTransform(p, [t, t + 0.05], [0, w * (1 - cut)], { clamp: true });
  const pieno = useTransform(p, [t + 0.035, t + 0.065], [1, 0], { clamp: true });
  const tratteggio = useTransform(p, [t + 0.025, t + 0.065], [0, 1], { clamp: true });
  const punto = useTransform(p, [t, t + 0.05], [1, 0.12], { clamp: true });
  if (riga.cut == null) {
    return (
      <g>
        <line x1={0} y1={y} x2={w - 5} y2={y} stroke="var(--c-thread)" strokeWidth={1.25} strokeLinecap="round" />
        <circle cx={w - 2} cy={y} r={1.7} fill="var(--c-accent)" />
      </g>
    );
  }
  return (
    <g>
      <motion.line x1={0} y1={y} x2={w * cut} y2={y} stroke="#6F8A82" strokeWidth={1.4} strokeLinecap="round" strokeDasharray="1.5 5" style={{ opacity: tratteggio }} />
      <motion.line x1={0} y1={y} x2={w - 5} y2={y} stroke="var(--c-thread)" strokeWidth={1.25} strokeLinecap="round" strokeDasharray={`${w} ${w}`} style={{ strokeDashoffset: offset, opacity: pieno }} />
      <motion.circle cx={w - 2} cy={y} r={1.7} fill="var(--c-accent)" style={{ opacity: punto }} />
    </g>
  );
}

function Nota({ p, da, a, titolo, fonte, className, style }: { p: MotionValue<number>; da: number; a: number; titolo: string; fonte: string; className?: string; style?: React.CSSProperties }) {
  const opacity = useTransform(p, [da, a], [0, 1], { clamp: true });
  const y = useTransform(p, [da, a], [10, 0], { clamp: true });
  return (
    <motion.div className={cn("max-w-[22rem]", className)} style={{ ...style, opacity, y }}>
      <p className="font-display text-[19px] font-semibold leading-snug tracking-[-0.02em] text-teal-ink md:text-[20px]">{titolo}</p>
      <p className="mt-1 text-[13px] leading-[1.45] text-ink-3">{fonte}</p>
    </motion.div>
  );
}

export function Problema() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const fermo = useMotionValue(0.5);
  const p = reduce ? fermo : scrollYProgress;
  const valore = useTransform(p, [0.06, 0.44, 0.58, 0.88], [100, 58, 58, 44], { clamp: true });
  const cifra = useTransform(valore, (v) => String(Math.round(v)));
  const [cervicale, setCervicale] = useState(false);
  useMotionValueEvent(p, "change", (v) => setCervicale(v > 0.56));
  const [campo, { w, h }] = useSize<HTMLDivElement>();
  const modello = useMemo(() => righe(), []);
  const stretto = w > 0 && w < 520;
  const yDi = (r: number) => 4 + (r * (h - 8)) / (RIGHE - 1);

  return (
    <section ref={ref} className={cn("relative", !reduce && "h-[320vh]")} aria-label="Il problema: molti inviti non diventano un appuntamento">
      <div className={cn(reduce ? "py-28" : "sticky top-0 flex h-[100svh] items-center overflow-hidden pt-16")}>
        <div className="site-wrap grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
          <div>
            <p className="text-[18px] text-ink-2 md:text-[20px]">
              Su 100 donne invitate{" "}
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={cervicale ? "c" : "m"} className="inline-block text-teal-ink" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                  {cervicale ? "allo screening cervicale" : "alla mammografia"}
                </motion.span>
              </AnimatePresence>
            </p>
            <p className="mt-1 flex items-baseline gap-4">
              <motion.span className="cifra text-[clamp(112px,13vw,188px)] font-bold leading-[0.86] text-teal">{cifra}</motion.span>
              <span className="text-[18px] text-ink-2 md:text-[20px]">aderiscono</span>
            </p>
            <p className="site-title mt-7 max-w-[16ch] text-[26px] text-teal-ink md:text-[34px]">L&apos;invito parte. Spesso non arriva alla persona.</p>
            {reduce && <p className="mt-4 text-[15px] text-ink-2">Screening cervicale: 44 su 100.</p>}
            <p className="mt-8 hidden text-[13px] text-ink-3 lg:block">Osservatorio Nazionale Screening, 2025</p>
          </div>
          <div>
            <div ref={campo} className="relative h-[230px] w-full md:h-[380px] lg:h-[460px]">
              {w > 0 && (
                <svg width={w} height={h} className="absolute inset-0 overflow-visible" role="img" aria-label="Cento fili: quelli interrotti sono gli inviti che non diventano un appuntamento">
                  {modello.map((riga, r) => (
                    <Linea key={r} y={yDi(r)} w={w} riga={riga} p={p} />
                  ))}
                </svg>
              )}
              {w > 0 && !stretto && (
                <>
                  <Nota p={p} da={0.26} a={0.36} titolo="«Mai ricevuta la lettera»" fonte="4 su 10, Salute Donna 2026 (autodichiarato)" className="absolute" style={{ left: "51%", top: yDi(16) }} />
                  <Nota p={p} da={0.36} a={0.46} titolo="«Penso di non averne bisogno»" fonte="primo motivo, PASSI (ISS)" className="absolute" style={{ left: "51%", top: yDi(57) }} />
                </>
              )}
            </div>
            {stretto && (
              <div className="mt-5 grid gap-4">
                <Nota p={p} da={0.26} a={0.36} titolo="«Mai ricevuta la lettera»" fonte="4 su 10, Salute Donna 2026 (autodichiarato)" />
                <Nota p={p} da={0.36} a={0.46} titolo="«Penso di non averne bisogno»" fonte="primo motivo, PASSI (ISS)" />
              </div>
            )}
            <p className="mt-5 text-[13px] text-ink-3 lg:hidden">Osservatorio Nazionale Screening, 2025</p>
          </div>
        </div>
      </div>
    </section>
  );
}
