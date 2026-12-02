"use client";
import { Lock } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { Pitto, type NomePitto } from "@/components/aida/Pittogrammi";
import { S } from "@/components/aida/motion";
import { cn } from "@/lib/utils";

/** Fiducia: le regole del prodotto in cinque righe, e la condivisione con l'associazione che decide la persona. */
const RIGHE: { pitto: NomePitto; testo: string }[] = [
  { pitto: "scudo", testo: "Nessuna diagnosi, nessun consiglio sui farmaci." },
  { pitto: "telefono", testo: "In emergenza indica il 112." },
  { pitto: "persona", testo: "Ogni modifica chiede la tua conferma." },
  { pitto: "persone", testo: "L'associazione vede solo ciò che scegli." },
  { pitto: "documento", testo: "Nel prototipo, solo dati sintetici." },
];
const AMBITI = ["Recapito", "Richieste", "Appuntamenti"];

function Interruttore({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={onChange} className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200", on ? "bg-teal" : "bg-line-strong")}>
      <motion.span className="absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-xs" animate={{ x: on ? 20 : 0 }} transition={S.viva} />
    </button>
  );
}

export function Fiducia() {
  const [ambiti, setAmbiti] = useState([true, true, false]);
  return (
    <section className="py-24 md:py-40" aria-label="Fiducia, regole e rete umana">
      <div className="site-wrap grid gap-14 lg:grid-cols-2 lg:gap-24">
        <div>
          <h2 className="site-title max-w-[11ch] text-[44px] text-teal-ink md:text-[68px]">Le persone decidono. Aida organizza.</h2>
          <div className="mt-12 max-w-[21rem] rounded-sheet bg-surface p-5 shadow-sopra">
            <p className="text-[13px] text-ink-3">Rete Salute Demo</p>
            <ul className="mt-2">
              {AMBITI.map((a, i) => (
                <li key={a} className="flex items-center justify-between border-b border-line py-3">
                  <span className="text-[16px] text-ink">{a}</span>
                  <Interruttore on={ambiti[i]} label={`Condividi: ${a}`} onChange={() => setAmbiti((v) => v.map((x, k) => (k === i ? !x : x)))} />
                </li>
              ))}
              <li className="flex items-center justify-between pt-3 text-ink-3">
                <span className="text-[16px]">Documenti sanitari</span>
                <Lock className="mr-3 size-[18px]" aria-label="Mai condivisi" />
              </li>
            </ul>
          </div>
        </div>
        <ul className="self-center">
          {RIGHE.map((r) => (
            <li key={r.testo} className="flex items-center gap-5 border-t border-line py-6 last:border-b">
              <Pitto name={r.pitto} size={26} className="shrink-0 text-thread" />
              <span className="font-display text-[20px] font-medium tracking-[-0.015em] text-teal-ink md:text-[23px]">{r.testo}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
