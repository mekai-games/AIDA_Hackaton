"use client";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { E } from "./motion";

const fmt = (n: number) => new Intl.NumberFormat("it-IT").format(Math.round(n));
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Cifra che scorre al nuovo valore (comportamento 7: contatore). */
export function Cifra({ value, className, duration = 0.9 }: { value: number; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  const reduce = useReducedMotion();
  useIso(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce || prev.current === value) {
      node.textContent = fmt(value);
      prev.current = value;
      return;
    }
    // Le cifre dei titoli (Fraunces) sono proporzionali: durante il conteggio riserva la larghezza
    // del numero più largo fra partenza e arrivo, così la frase accanto non si sposta.
    const largo = (n: number) => {
      node.textContent = fmt(n);
      return node.getBoundingClientRect().width;
    };
    node.style.minWidth = "";
    node.style.minWidth = `${Math.ceil(Math.max(largo(prev.current), largo(value)))}px`;
    node.textContent = fmt(prev.current);
    const controls = animate(prev.current, value, {
      duration,
      ease: E.arrivo,
      onUpdate: (v) => (node.textContent = fmt(v)),
      onComplete: () => (node.style.minWidth = ""),
    });
    prev.current = value;
    return () => {
      controls.stop();
      node.style.minWidth = "";
    };
  }, [value, reduce, duration]);
  return <span ref={ref} className={cn("cifra inline-block", className)} aria-label={fmt(value)} suppressHydrationWarning />;
}
