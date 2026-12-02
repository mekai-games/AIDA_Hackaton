"use client";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/** Segmenti: al posto delle pillole di filtro. Il tratto sotto la voce attiva è un pezzo di filo. */
export function Segmenti<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: [T, string, number?][]; className?: string }) {
  return (
    <div className={cn("inline-flex gap-1", className)} role="tablist">
      {options.map(([k, l, n]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={cn("relative h-9 shrink-0 whitespace-nowrap rounded-control px-3 text-[14px] transition-colors", value === k ? "font-semibold text-ink" : "text-ink-3 hover:text-ink")}>
          {l}
          {n != null && <span className="ml-1.5 font-normal text-ink-3 tabular">{n}</span>}
          {value === k && <motion.span layoutId={`seg-${options.map((o) => o[0]).join("")}`} className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
        </button>
      ))}
    </div>
  );
}
