"use client";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { useMedia } from "./hooks";

/**
 * Magnete (lo schema «Magnet» di React Bits): il contenuto si sporge di pochi pixel verso il puntatore
 * quando gli passa vicino. Solo con mouse e senza riduzione del movimento.
 */
export function Magnete({ children, forza = 0.22, margine = 18, className }: { children: React.ReactNode; forza?: number; margine?: number; className?: string }) {
  const reduce = useReducedMotion();
  const mouse = useMedia("(hover: hover) and (pointer: fine)");
  const ref = useRef<HTMLSpanElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 260, damping: 18, mass: 0.4 });
  const y = useSpring(my, { stiffness: 260, damping: 18, mass: 0.4 });
  const attivo = mouse && !reduce;

  const muovi = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    mx.set((e.clientX - (r.left + r.width / 2)) * forza);
    my.set((e.clientY - (r.top + r.height / 2)) * forza);
  };
  const lascia = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <span
      ref={ref}
      className={cn("inline-block", className)}
      style={attivo ? { padding: margine, margin: -margine } : undefined}
      onPointerMove={attivo ? muovi : undefined}
      onPointerLeave={attivo ? lascia : undefined}
    >
      <motion.span className="inline-block" style={attivo ? { x, y } : undefined}>
        {children}
      </motion.span>
    </span>
  );
}
