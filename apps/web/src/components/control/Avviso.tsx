"use client";
import { CheckCircle2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { S } from "@/components/aida/motion";

/** Messaggio di conferma in basso: dice cosa è appena successo, poi sparisce. */
export function Avviso({ testo, onClose }: { testo: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!testo) return;
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [testo, onClose]);
  return (
    <AnimatePresence>
      {testo && (
        <motion.div
          role="status" aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[1100] flex max-w-[min(560px,calc(100vw-32px))] -translate-x-1/2 items-center gap-3 rounded-sheet bg-night px-5 py-3.5 text-[14px] text-white shadow-[var(--shadow-sopra)]"
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={S.morbida}
        >
          <CheckCircle2 className="size-4 shrink-0 text-mint" />
          <span className="flex-1">{testo}</span>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="text-white/70 hover:text-white"><X className="size-4" /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

