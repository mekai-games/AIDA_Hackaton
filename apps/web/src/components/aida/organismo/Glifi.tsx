"use client";
import { motion } from "motion/react";
import type { Nodo } from "./geometria";

/** Glifi vivi: quando un modulo lavora, il suo segno mostra COSA sta facendo. */
export function Glifo({ nodo, attivo, colore, size }: { nodo: Nodo; attivo: boolean; colore: string; size: number }) {
  const s = { fill: "none", stroke: colore, strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const loop = (d: number) => ({ duration: d, repeat: Infinity, ease: "easeInOut" as const });
  let body: React.ReactNode = null;
  switch (nodo) {
    case "voice":
      body = [5, 8.5, 12, 15.5, 19].map((x, i) => {
        const h = [2, 6, 11, 6, 2][i];
        return <motion.line key={x} x1={x} x2={x} {...s} strokeWidth={2.1} initial={false} animate={attivo ? { y1: [12 - h / 2, 12 - h, 12 - h / 3, 12 - h / 2], y2: [12 + h / 2, 12 + h, 12 + h / 3, 12 + h / 2] } : { y1: 12 - h / 2, y2: 12 + h / 2 }} transition={attivo ? { ...loop(0.7 + i * 0.07), delay: i * 0.06 } : { duration: 0.3 }} />;
      });
      break;
    case "outreach":
      body = (
        <>
          <circle cx="7" cy="17" r="1.9" fill={colore} />
          {[5.5, 10.5].map((r, i) => (
            <motion.path key={r} d={`M7 ${17 - r}a${r} ${r} 0 0 1 ${r} ${r}`} {...s} initial={false} animate={attivo ? { opacity: [0.25, 1, 0.25], scale: [0.92, 1.06, 0.92] } : { opacity: 1, scale: 1 }} transition={attivo ? { ...loop(1.1), delay: i * 0.22 } : { duration: 0.3 }} style={{ transformOrigin: "7px 17px" }} />
          ))}
        </>
      );
      break;
    case "scheduling":
      body = [[5, 5], [13, 5], [5, 13], [13, 13]].map(([x, y], i) => (
        <motion.rect key={i} x={x} y={y} width="6" height="6" rx="1.8" stroke={colore} strokeWidth={1.7} initial={false} animate={attivo ? { fill: i === 1 ? [colore, "rgba(0,0,0,0)", "rgba(0,0,0,0)"] : i === 2 ? ["rgba(0,0,0,0)", colore, colore] : "rgba(0,0,0,0)" } : { fill: i === 1 ? colore : "rgba(0,0,0,0)" }} transition={attivo ? loop(1.5) : { duration: 0.3 }} />
      ));
      break;
    case "memory":
      body = (
        <>
          <rect x="5" y="15.5" width="14" height="3.4" rx="1.7" {...s} />
          <rect x="5" y="10.3" width="14" height="3.4" rx="1.7" {...s} />
          <motion.rect x="5" width="14" height="3.4" rx="1.7" fill={colore} stroke={colore} strokeWidth={1.7} initial={false} animate={attivo ? { y: [-1, 5.1, 5.1], opacity: [0, 1, 1] } : { y: 5.1, opacity: 1 }} transition={attivo ? loop(1.5) : { duration: 0.3 }} />
        </>
      );
      break;
    case "navigator":
      body = (
        <>
          <motion.path d="M6 18c3.2-1 3-5 6-6s2.800-5 6-6" {...s} initial={false} animate={attivo ? { pathLength: [0, 1, 1] } : { pathLength: 1 }} transition={attivo ? loop(1.5) : { duration: 0.3 }} />
          <circle cx="6" cy="18" r="1.9" fill={colore} />
          <circle cx="18" cy="6" r="1.9" fill={colore} />
        </>
      );
      break;
    case "community":
      body = (
        <>
          <motion.circle cy="12" r="4.200" {...s} initial={false} animate={attivo ? { cx: [7.5, 9.7, 7.5] } : { cx: 9 }} transition={attivo ? loop(1.3) : { duration: 0.3 }} />
          <motion.circle cy="12" r="4.200" {...s} initial={false} animate={attivo ? { cx: [16.5, 14.3, 16.5] } : { cx: 15 }} transition={attivo ? loop(1.3) : { duration: 0.3 }} />
        </>
      );
      break;
    case "insight":
      body = [6, 10, 14, 18].map((x, i) => {
        const h = [4, 8, 6, 11][i];
        const alt = [9, 5, 11, 7][i];
        return <motion.line key={x} x1={x} x2={x} y1={18} {...s} strokeWidth={2.300} initial={false} animate={attivo ? { y2: [18 - h, 18 - alt, 18 - h] } : { y2: 18 - h }} transition={attivo ? { ...loop(1.4), delay: i * 0.08 } : { duration: 0.3 }} />;
      });
      break;
    default:
      body = <circle cx="12" cy="12" r="4" {...s} />;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {body}
    </svg>
  );
}
