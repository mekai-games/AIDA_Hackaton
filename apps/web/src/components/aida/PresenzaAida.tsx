"use client";
import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { D, E, S } from "./motion";

export type StatoAida = "riposo" | "ascolto" | "elaborazione" | "comunicazione" | "completamento";

export const FRASE_STATO: Record<StatoAida, string> = {
  riposo: "In ascolto",
  ascolto: "Ti ascolto",
  elaborazione: "Ci penso",
  comunicazione: "Sta parlando",
  completamento: "Fatto",
};

/**
 * Presenza di Aida: il logo ORIGINALE (mai ridisegnato) si muove intero; attorno, un'aura fatta di filo
 * cambia forma con lo stato (docs/redesign/08-motion.md).
 */
export function PresenzaAida({ state = "riposo", size = 40, tone = "chiaro", className }: { state?: StatoAida; size?: number; tone?: "chiaro" | "notte"; className?: string }) {
  const reduce = useReducedMotion();
  const box = size * 1.5;
  const r = box / 2 - 2;
  const c = 2 * Math.PI * r;
  const filo = tone === "notte" ? "#8CCBB6" : "var(--c-thread)";
  const logo = reduce
    ? {}
    : {
        riposo: { scale: [1, 1.03, 1], rotate: 0, transition: { duration: 4, repeat: Infinity, ease: "easeInOut" as const } },
        ascolto: { scale: 1.04, rotate: -4, transition: S.morbida },
        elaborazione: { scale: 1, rotate: [-2, 2, -2], transition: { duration: 2.4, repeat: Infinity, ease: "easeInOut" as const } },
        comunicazione: { scale: [1, 1.035, 1], y: [0, -1.5, 0], rotate: 0, transition: { duration: 0.9, repeat: Infinity, ease: "easeInOut" as const } },
        completamento: { scale: [0.94, 1.06, 1], rotate: 0, transition: { duration: 0.5, ease: E.arrivo } },
      }[state];
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center", className)} style={{ width: box, height: box }} role="img" aria-label={`Aida: ${FRASE_STATO[state].toLowerCase()}`}>
      <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} className="absolute inset-0" aria-hidden>
        {state === "ascolto" && (
          <motion.circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={filo} strokeWidth={1.75}
            initial={{ opacity: 0.2, scale: 0.86 }} animate={reduce ? { opacity: 0.7, scale: 1 } : { opacity: [0.25, 0.8, 0.25], scale: [0.86, 1, 0.86] }}
            transition={{ duration: 1.6, repeat: reduce ? 0 : Infinity, ease: "easeInOut" }} style={{ transformOrigin: "50% 50%" }} />
        )}
        {state === "elaborazione" && (
          <motion.circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={filo} strokeWidth={1.75} strokeLinecap="round"
            strokeDasharray={`${c * 0.22} ${c * 0.06} 2 ${c * 0.06} 2 ${c}`}
            animate={reduce ? undefined : { rotate: 360 }} transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }} style={{ transformOrigin: "50% 50%" }} />
        )}
        {state === "comunicazione" &&
          [0, 1, 2].map((i) => (
            <motion.circle key={i} cx={box / 2} cy={box / 2} r={r - i * 0.5} fill="none" stroke={filo} strokeWidth={1.5} strokeLinecap="round"
              strokeDasharray={`${c * 0.16} ${c * 0.84}`} strokeDashoffset={-(c / 3) * i}
              animate={reduce ? undefined : { opacity: [0.35, 1, 0.35], strokeDasharray: [`${c * 0.1} ${c * 0.9}`, `${c * 0.2} ${c * 0.8}`, `${c * 0.1} ${c * 0.9}`] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.18, ease: "easeInOut" }} style={{ transformOrigin: "50% 50%", rotate: -90 }} />
          ))}
        {state === "completamento" && (
          <motion.circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={filo} strokeWidth={2} strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 1, 0.35] }}
            transition={{ duration: D.ampia, ease: E.arrivo }} style={{ transformOrigin: "50% 50%", rotate: -90 }} />
        )}
      </svg>
      <motion.span className="relative block" animate={logo} style={{ width: size, height: size * (177 / 189) }}>
        <Image src="/brand/aida-icon.png" alt="" width={Math.round(size)} height={Math.round(size * (177 / 189))} className="size-full select-none" draggable={false} />
      </motion.span>
    </span>
  );
}
