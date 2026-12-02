"use client";
import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useNow } from "@/lib/clock";
import { DEMO } from "@/lib/organismo";
import type { StatoAida } from "../PresenzaAida";
import type { Flusso, Nodo } from "./geometria";
import { Organismo } from "./Organismo";

/**
 * Versione dimostrativa dell'organismo per il sito: riproduce in ciclo la telefonata di Maria.
 * È una SIMULAZIONE e va sempre mostrata con l'etichetta "Dimostrazione simulata".
 */
export function OrganismoDemo({ className, onFrase, tono }: { className?: string; onFrase?: (frase: string, passo: number, totale: number) => void; tono?: "notte" | "giorno" }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const reduce = useReducedMotion();
  const now = useNow();
  const [flussi, setFlussi] = useState<Flusso[]>([]);
  const [attivi, setAttivi] = useState<Partial<Record<Nodo, number>>>({});
  const [stato, setStato] = useState<StatoAida>("riposo");
  const [richieste, setRichieste] = useState(0);
  const [sel, setSel] = useState<Nodo | null>(null);
  const cb = useRef(onFrase);
  useEffect(() => {
    cb.current = onFrase;
  });

  useEffect(() => {
    if (!inView) return;
    let vivo = true;
    let i = 0;
    let giro = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const avanti = () => {
      if (!vivo) return;
      if (i >= DEMO.length) {
        timers.push(setTimeout(() => {
          i = 0;
          giro++;
          setFlussi([]);
          setRichieste(0);
          setStato("riposo");
          avanti();
        }, 5200));
        return;
      }
      const p = DEMO[i];
      timers.push(setTimeout(() => {
        if (!vivo) return;
        const id = `demo-${giro}-${i}`;
        setFlussi((l) => [...l.slice(-9), { id, percorso: p.percorso, etichetta: p.etichetta, tono: p.tono ?? "aida", bloccato: p.bloccato, origine: "demo" }]);
        p.percorso.forEach((n, k) => timers.push(setTimeout(() => vivo && setAttivi((a) => ({ ...a, [n]: Date.now() })), reduce ? 0 : k * 550)));
        if (p.percorso.includes("guardian") || p.percorso.some((n) => ["telefono", "sms", "operatore", "gestionale"].includes(n))) timers.push(setTimeout(() => vivo && setAttivi((a) => ({ ...a, guardian: Date.now() })), 330));
        if (p.stato) setStato(p.stato);
        if (p.richiesta) setRichieste((r) => r + 1);
        cb.current?.(p.frase, i + 1, DEMO.length);
        i++;
        avanti();
      }, p.dopo));
    };
    avanti();
    return () => {
      vivo = false;
      timers.forEach(clearTimeout);
    };
  }, [inView, reduce]);

  return (
    <div ref={ref} className={className}>
      <Organismo flussi={flussi} attivi={attivi} now={now} statoAida={stato} richieste={richieste} selezionato={sel} onSelect={(n) => setSel((s) => (s === n ? null : n))} tono={tono} />
    </div>
  );
}
