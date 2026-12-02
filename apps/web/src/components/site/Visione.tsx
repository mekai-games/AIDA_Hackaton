"use client";
import { motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { PresenzaAida, type StatoAida } from "@/components/aida/PresenzaAida";
import { useSize } from "./hooks";

/** Visione: il filo che ha attraversato la pagina arriva ad Aida, che completa il gesto. */
export function Visione({ gutter }: { gutter: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [misura, { w }] = useSize<HTMLDivElement>();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "start 18%"] });
  const tratto = useTransform(scrollYProgress, [0, 1], [0, 1], { clamp: true });
  const intero = useMotionValue(1);
  const [stato, setStato] = useState<StatoAida>(reduce ? "riposo" : "elaborazione");
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (reduce) return;
    setStato((s) => (v >= 0.98 ? (s === "elaborazione" ? "completamento" : s) : "elaborazione"));
  });
  // dal margine sinistro (dove corre il filo conduttore) fino al logo, al centro
  const cx = w / 2;
  const cy = 148;
  const d = w ? `M0,0 C0,${cy * 0.9} ${cx * 0.55},${cy} ${cx - 62},${cy}` : "";
  return (
    <section ref={ref} className="site-night relative overflow-hidden bg-night text-white" aria-label="La visione">
      <div ref={misura} className="pointer-events-none absolute inset-y-0 right-0 hidden md:block" style={{ left: gutter }}>
        {w > 0 && (
          <svg width={w} height={cy + 20} className="overflow-visible" aria-hidden>
            <motion.path d={d} fill="none" stroke="#8CCBB6" strokeOpacity={0.7} strokeWidth={1.75} strokeLinecap="round" style={{ pathLength: reduce ? intero : tratto }} />
          </svg>
        )}
      </div>
      <div className="site-wrap relative flex flex-col items-center pb-24 pt-[100px] text-center md:pb-32">
        <PresenzaAida state={stato} size={64} tone="notte" />
        <h2 className="site-title mt-10 max-w-[18ch] text-[36px] md:text-[58px]">Un sistema sanitario che non aspetta: raggiunge, accompagna, resta.</h2>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-7 gap-y-4">
          <Link href="/accesso" className="inline-flex h-[52px] items-center rounded-control bg-[#B8D8C5] px-6 text-[16px] font-medium text-night transition-transform duration-150 active:scale-[0.98]">
            Esplora la piattaforma
          </Link>
          <a href="#come-funziona" className="text-[16px] font-medium text-white underline decoration-[#8CCBB6] decoration-[1.5px] underline-offset-[6px]">
            Rivedi la storia
          </a>
        </div>
        <p className="mt-14 text-[14px] text-white/55">Poi: Fascicolo Sanitario, farmacie, altre lingue.</p>
      </div>
    </section>
  );
}
