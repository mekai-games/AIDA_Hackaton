"use client";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { useSize } from "./hooks";

/**
 * Il filo conduttore: un tratto unico lungo il margine sinistro che avanza con lo scorrimento,
 * dall'hero fino all'ultima sezione. Solo trasformazioni (scaleY e translateY): nessun ricalcolo dell'impaginazione.
 */
export function FiloConduttore({ gutter, children }: { gutter: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [misura, { h }] = useSize<HTMLDivElement>();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 62%", "end 62%"] });
  const scala = useTransform(scrollYProgress, [0, 1], [0, 1], { clamp: true });
  const y = useTransform(scala, (v) => v * h);
  return (
    <div ref={ref} className="relative">
      <div ref={misura} className="pointer-events-none absolute inset-y-0 z-20 hidden w-px md:block" style={{ left: gutter }} aria-hidden>
        <div className="absolute inset-0 w-[1.75px] bg-[repeating-linear-gradient(to_bottom,#B4C2BB_0_2px,transparent_2px_9px)]" />
        {!reduce && (
          <>
            <motion.div className="absolute inset-0 w-[1.75px] origin-top bg-thread" style={{ scaleY: scala }} />
            <motion.span className="absolute -left-[4.5px] -top-[5px] size-[11px] rounded-full border-2 border-teal bg-aida" style={{ y }} />
          </>
        )}
        {reduce && <div className="absolute inset-0 w-[1.75px] bg-thread" />}
      </div>
      {children}
    </div>
  );
}
