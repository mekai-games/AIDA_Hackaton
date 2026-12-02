"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useMemo, useState } from "react";
import { PresenzaAida, type StatoAida } from "@/components/aida/PresenzaAida";
import { E } from "@/components/aida/motion";
import { cn } from "@/lib/utils";
import { seme, spirale, useSize } from "./hooks";

/**
 * Scena dell'hero: gli inviti partono da sinistra come fili. Alcuni arrivano alla persona (punto pieno),
 * altri si sfilacciano a metà e restano tratteggiati. Aida ne completa uno alla volta: prima il cavo
 * a spirale di una telefonata, poi il tratto pieno. Illustrazione, nessun dato.
 */
interface Filo { y: number; arriva: boolean; d: string; coda: { x: number; y: number; l: number; o: number }[] }

function modello(w: number, h: number, n: number) {
  const rnd = seme(58);
  // stessi margini di .site-wrap, così i fili partono allineati al titolo
  const mx = Math.max(0, (w - 1360) / 2) + Math.max(20, Math.min(88, w * 0.06));
  const x0 = mx + 4;
  const x1 = w - mx - 4;
  const L = x1 - x0;
  const top = 18;
  const bottom = h - 46;
  // esattamente il 58% arriva (come l'adesione alla mammografia), in ordine sparso ma fisso
  const arrivano = Array.from({ length: n }, (_, i) => i < Math.round(n * 0.58));
  for (let i = arrivano.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arrivano[i], arrivano[j]] = [arrivano[j], arrivano[i]];
  }
  const fili: Filo[] = arrivano.map((arriva, i) => {
    const y = top + (i * (bottom - top)) / (n - 1);
    const a = (rnd() - 0.5) * 26;
    const b = (rnd() - 0.5) * 26;
    if (arriva) return { y, arriva, d: `M${x0},${y} C${x0 + L * 0.33},${y + a} ${x0 + L * 0.66},${y + b} ${x1},${y}`, coda: [] };
    const bx = x0 + L * (0.2 + rnd() * 0.2);
    const ey = y + a * 0.5;
    return {
      y, arriva,
      d: `M${x0},${y} C${x0 + (bx - x0) * 0.4},${y + a * 0.4} ${x0 + (bx - x0) * 0.75},${ey} ${bx},${ey}`,
      coda: [ { x: bx + 9, y: ey + 2, l: 5, o: 0.55 }, { x: bx + 24, y: ey + 5, l: 4, o: 0.35 }, { x: bx + 44, y: ey + 10, l: 3, o: 0.18 } ],
    };
  });
  const ax = x0 + L * (w < 640 ? 0.56 : 0.54);
  const ay = (top + bottom) / 2;
  const incompleti = fili.map((f, i) => ({ f, i })).filter((x) => !x.f.arriva);
  // ordine di completamento: alterna alto e basso, così i tratti di Aida non si sovrappongono
  const ordine = incompleti.map((x, k) => ({ ...x, k: (k * 5) % incompleti.length })).sort((p, q) => p.k - q.k);
  return { x0, x1, ax, ay, fili, ordine, top, bottom };
}

export function ScenaFili({ className }: { className?: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const reduce = useReducedMotion();
  const maskId = useId();
  const piccolo = w > 0 && w < 640;
  const m = useMemo(() => (w && h ? modello(w, h, piccolo ? 11 : 20) : null), [w, h, piccolo]);
  const [passo, setPasso] = useState(-1);
  const [stato, setStato] = useState<StatoAida>("riposo");

  useEffect(() => {
    if (reduce || !m) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tick = () => {
      setPasso((p) => p + 1);
      setStato("comunicazione");
      timers.push(setTimeout(() => setStato("completamento"), 1700));
      timers.push(setTimeout(() => setStato("riposo"), 2600));
    };
    let ciclo: ReturnType<typeof setInterval> | undefined;
    // il primo tratto parte quando i fili sono disegnati; poi uno ogni tre secondi (tre per ciclo: circa nove secondi)
    const avvio = setTimeout(() => {
      tick();
      ciclo = setInterval(tick, 3000);
    }, 2600);
    return () => {
      clearTimeout(avvio);
      if (ciclo) clearInterval(ciclo);
      timers.forEach(clearTimeout);
    };
  }, [reduce, m]);

  const attivi = useMemo(() => {
    if (!m) return [];
    const n = m.ordine.length;
    const passi = reduce ? [2, 1, 0] : [passo, passo - 1, passo - 2].filter((p) => p >= 0);
    return passi.map((p) => {
      const t = m.ordine[p % n];
      const chiamata = p % 3 === 0;
      const tx = m.x1;
      const ty = t.f.y;
      const d = chiamata
        ? spirale(m.ax + 30, m.ay + (ty - m.ay) * 0.12, tx, ty, { quota: 0.36, raggio: piccolo ? 5 : 7, passo: piccolo ? 12 : 15 })
        : `M${m.ax + 30},${m.ay + (ty - m.ay) * 0.12} C${m.ax + (tx - m.ax) * 0.45},${m.ay + (ty - m.ay) * 0.2} ${tx - (tx - m.ax) * 0.4},${ty} ${tx},${ty}`;
      return { p, i: t.i, d, tx, ty, chiamata };
    });
  }, [m, passo, reduce, piccolo]);

  return (
    <div ref={ref} className={cn("relative w-full", className)} role="img" aria-label="Illustrazione: gli inviti partono come fili; alcuni arrivano alle persone, altri si interrompono; Aida completa quelli interrotti.">
      {m && (
        <>
          <svg width={w} height={h} className="absolute inset-0" aria-hidden>
            <defs>
              <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}>
                {m.fili.filter((f) => !f.arriva).map((f, k) => (
                  <motion.path key={k} d={f.d} stroke="#fff" strokeWidth={8} fill="none" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: E.arrivo, delay: 0.25 + k * 0.05 }} />
                ))}
              </mask>
            </defs>
            {/* fili che arrivano */}
            {m.fili.map((f, i) =>
              f.arriva ? (
                <motion.path key={i} d={f.d} fill="none" stroke="var(--c-thread)" strokeOpacity={0.75} strokeWidth={1.5} strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: E.arrivo, delay: 0.2 + i * 0.03 }} />
              ) : null,
            )}
            {/* fili che si interrompono: tratteggiati, con la coda che si sfilaccia */}
            <g mask={`url(#${maskId})`}>
              {m.fili.map((f, i) => (!f.arriva ? <path key={i} d={f.d} fill="none" stroke="#7C958D" strokeWidth={1.6} strokeLinecap="round" strokeDasharray="2 6.5" /> : null))}
            </g>
            {m.fili.map((f, i) =>
              f.coda.map((c, k) => (
                <motion.line key={`${i}-${k}`} x1={c.x} y1={c.y} x2={c.x + c.l} y2={c.y + 1} stroke="#7C958D" strokeWidth={1.6} strokeLinecap="round" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: c.o }} transition={{ delay: 1.5 + k * 0.12, duration: 0.5 }} />
              )),
            )}
            {/* origine e persone */}
            {m.fili.map((f, i) => (
              <g key={i}>
                <circle cx={m.x0} cy={f.y} r={2.5} fill="var(--c-accent)" />
                <motion.circle cx={m.x1} cy={f.y} r={piccolo ? 3.5 : 4.5} fill={f.arriva ? "var(--c-accent)" : "var(--c-bg)"} stroke={f.arriva ? "var(--c-accent)" : "#B4C2BB"} strokeWidth={1.5} initial={reduce ? false : { scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: f.arriva ? 1.3 + i * 0.03 : 1.2, duration: 0.4, ease: E.arrivo }} style={{ transformOrigin: `${m.x1}px ${f.y}px` }} />
              </g>
            ))}
            {/* i tratti di Aida */}
            <AnimatePresence>
              {attivi.map((a) => (
                <motion.g key={a.p} initial={false} exit={{ opacity: 0, transition: { duration: 0.9 } }}>
                  <motion.path d={a.d} fill="none" stroke="var(--c-accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.7, ease: E.passo }} />
                  <motion.circle cx={a.tx} cy={a.ty} r={piccolo ? 4 : 5.5} fill="var(--c-accent)" initial={reduce ? false : { scale: 0 }} animate={{ scale: [0, 1.5, 1] }} transition={{ delay: reduce ? 0 : 1.6, duration: 0.5, ease: E.arrivo }} style={{ transformOrigin: `${a.tx}px ${a.ty}px` }} />
                </motion.g>
              ))}
            </AnimatePresence>
          </svg>
          {/* Aida */}
          <motion.div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: m.ax, top: m.ay }} initial={reduce ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.9, duration: 0.6, ease: E.arrivo }}>
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ivory" style={{ width: piccolo ? 84 : 124, height: piccolo ? 84 : 124, boxShadow: "0 0 24px 18px var(--aida-ivory)" }} aria-hidden />
            <PresenzaAida state={reduce ? "riposo" : stato} size={piccolo ? 44 : 64} />
          </motion.div>
          <span className="absolute bottom-3 text-right text-[11.5px] text-ink-3/80" style={{ right: w - m.x1 - 6 }}>Illustrazione</span>
        </>
      )}
      {!m && <span className="sr-only">Illustrazione</span>}
    </div>
  );
}
