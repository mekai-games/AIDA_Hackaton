"use client";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { Cifra } from "./Cifra";
import { D, E, S } from "./motion";

/**
 * Il filo: tratteggiato = non ancora raggiunta, pieno = passo fatto, punto pieno = traguardo.
 * (docs/redesign/02-direzione-artistica.md)
 */

// ───────────── Filo di stato di una persona ─────────────
type Chiusura = "aperto" | "chiuso" | "persona";
const STATO: Record<string, { tappa: number; chiusura: Chiusura; parola: string; frase: string }> = {
  inviato: { tappa: 0, chiusura: "aperto", parola: "invito inviato", frase: "Invito inviato, non ancora raggiunta" },
  raggiunta: { tappa: 1, chiusura: "aperto", parola: "raggiunta", frase: "Raggiunta, in attesa di conferma" },
  confermato: { tappa: 2, chiusura: "aperto", parola: "confermata", frase: "Appuntamento confermato" },
  spostato: { tappa: 2, chiusura: "aperto", parola: "spostata e confermata", frase: "Appuntamento spostato e confermato" },
  presentata: { tappa: 3, chiusura: "aperto", parola: "presentata", frase: "Si è presentata all'appuntamento" },
  rifiutato: { tappa: 1, chiusura: "chiuso", parola: "ha detto no", frase: "Ha detto no: nessun altro contatto" },
  gia_fatto: { tappa: 1, chiusura: "chiuso", parola: "già fatto altrove", frase: "Esame già fatto fuori dal programma" },
  disdetto: { tappa: 2, chiusura: "chiuso", parola: "disdetta", frase: "Appuntamento disdetto" },
  irraggiungibile: { tappa: 0, chiusura: "persona", parola: "serve una persona", frase: "Non raggiunta dopo tutti i tentativi: serve una persona" },
};
export const parolaStato = (s: string) => STATO[s]?.parola ?? s;

export function FiloStato({ status, className, width = 112 }: { status: string; className?: string; width?: number }) {
  const st = STATO[status] ?? STATO.inviato;
  const reduce = useReducedMotion();
  const xs = [6, 6 + (width - 12) / 3, 6 + ((width - 12) / 3) * 2, width - 6];
  const pieno = st.chiusura === "chiuso" ? "var(--s-cancelled)" : "var(--c-accent)";
  const resto = st.chiusura === "persona" ? "var(--c-human)" : "var(--c-line-strong)";
  return (
    <svg width={width} height={14} viewBox={`0 0 ${width} 14`} role="img" aria-label={st.frase} className={cn("shrink-0 overflow-visible", className)}>
      {st.chiusura !== "chiuso" && st.tappa < 3 && (
        <line x1={xs[st.tappa]} y1={7} x2={xs[3]} y2={7} stroke={resto} strokeWidth={1.75} strokeDasharray="1.5 5.5" strokeLinecap="round" />
      )}
      {st.tappa > 0 && (
        <motion.line
          key={status}
          x1={xs[0]} y1={7} x2={xs[st.tappa]} y2={7}
          stroke={pieno} strokeWidth={2} strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: D.ampia, ease: E.arrivo }}
        />
      )}
      {xs.map((x, i) => {
        if (st.chiusura === "chiuso" && i > st.tappa) return null;
        const fatto = i <= st.tappa;
        const traguardo = i === 3 && st.tappa === 3;
        return <circle key={i} cx={x} cy={7} r={traguardo ? 4.5 : fatto ? 3.25 : 2.75} fill={fatto ? pieno : "var(--c-surface)"} stroke={fatto ? pieno : resto} strokeWidth={1.5} />;
      })}
      {st.chiusura === "chiuso" && <line x1={xs[st.tappa] + 9} y1={3} x2={xs[st.tappa] + 9} y2={11} stroke={pieno} strokeWidth={2} strokeLinecap="round" />}
    </svg>
  );
}

// ───────────── Filo di una campagna (inviti → raggiunte → confermate → presentate) ─────────────
export interface Tappa { key: string; label: string; value: number }

export function FiloCampagna({ total, totalLabel = "inviti", tappe, className, compact = false }: { total: number; totalLabel?: string; tappe: Tappa[]; className?: string; compact?: boolean }) {
  const reduce = useReducedMotion();
  const t = Math.max(1, total);
  const ord = [...tappe].sort((a, b) => a.value - b.value);
  const max = ord.length ? ord[ord.length - 1].value : 0;
  const toni = ["var(--c-accent)", "color-mix(in oklab, var(--c-accent) 72%, var(--c-thread))", "var(--c-thread)"];
  const y = compact ? 6 : 9;
  return (
    <div className={cn("relative w-full", compact ? "h-3" : "h-[74px]", className)} role="img" aria-label={`${total} ${totalLabel}: ${ord.map((x) => `${x.value} ${x.label}`).join(", ")}`}>
      {/* resto: ciò che è ancora da fare */}
      <svg className="absolute inset-x-0 top-0 h-5 w-full overflow-visible" preserveAspectRatio="none">
        <line x1={`${(max / t) * 100}%`} y1={y} x2="100%" y2={y} stroke="var(--c-line-strong)" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" />
      </svg>
      {[...ord].reverse().map((x, ri) => {
        const i = ord.length - 1 - ri;
        return (
          <motion.span
            key={x.key}
            className="absolute left-0 rounded-full"
            style={{ top: y - 1.5, height: 3, background: toni[Math.min(i, toni.length - 1)] }}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${(x.value / t) * 100}%` }}
            transition={{ ...S.morbida, delay: reduce ? 0 : 0.1 * i }}
          />
        );
      })}
      <span className="absolute left-0 size-[11px] -translate-x-0 rounded-full bg-accent" style={{ top: y - 5.5 }} />
      {ord.map((x, i) => {
        const px = (x.value / t) * 100;
        return (
          <motion.div key={x.key} className="absolute" style={{ top: 0 }} initial={false} animate={{ left: `${px}%` }} transition={S.morbida}>
            <span className="absolute size-[11px] -translate-x-1/2 rounded-full border-2 border-surface" style={{ top: y - 5.5, background: toni[Math.min(i, toni.length - 1)] }} />
            {!compact && (
              <div className="absolute -translate-x-1/2 whitespace-nowrap text-center" style={{ top: 22 }}>
                <Cifra value={x.value} className="block text-[20px] font-semibold leading-none text-ink" />
                <span className="mt-1 block text-[12px] text-ink-3">{x.label}</span>
              </div>
            )}
          </motion.div>
        );
      })}
      <span className="absolute right-0 size-[11px] rounded-full border-2 border-line-strong bg-surface" style={{ top: y - 5.5 }} />
      {!compact && (
        <div className="absolute right-0 text-right" style={{ top: 22 }}>
          <Cifra value={total} className="block text-[20px] font-semibold leading-none text-ink-2" />
          <span className="mt-1 block text-[12px] text-ink-3">{totalLabel}</span>
        </div>
      )}
    </div>
  );
}

// ───────────── Caricamento: fili tratteggiati che scorrono ─────────────
export function FiloAttesa({ righe = 4, className }: { righe?: number; className?: string }) {
  return (
    <div className={cn("space-y-7 py-2", className)} role="status" aria-label="Caricamento">
      {Array.from({ length: righe }).map((_, i) => (
        <svg key={i} className="h-1 w-full overflow-visible" preserveAspectRatio="none" style={{ opacity: 1 - i * 0.18, width: `${100 - i * 12}%` }}>
          <line x1="0" y1="2" x2="100%" y2="2" stroke="var(--c-line-strong)" strokeWidth={2} strokeLinecap="round" className="filo-attesa" />
        </svg>
      ))}
    </div>
  );
}
