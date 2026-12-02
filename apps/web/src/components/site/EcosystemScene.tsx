"use client";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState } from "react";
import { NODI, type Nodo } from "@/components/aida/organismo/geometria";
import { OrganismoDemo } from "@/components/aida/organismo/OrganismoDemo";
import { D, E } from "@/components/aida/motion";
import { DEMO } from "@/lib/organismo";
import { cn } from "@/lib/utils";

const MENTA = "#B8D8C5";
const DESCRITTI = (Object.keys(NODI) as Nodo[]).filter((n) => NODI[n].fa);

/**
 * L'organismo condiviso non espone il nodo sotto il puntatore: lo si ricava dall'etichetta
 * accessibile del pulsante ("Voice, al lavoro", "Guardian: la membrana di sicurezza").
 */
function nodoDa(target: EventTarget | null): Nodo | null {
  const pulsante = target instanceof Element ? target.closest("button[aria-label]") : null;
  const nome = pulsante?.getAttribute("aria-label")?.split(/[,:]/)[0].trim();
  return DESCRITTI.find((n) => NODI[n].nome === nome) ?? null;
}

/** La sequenza della telefonata come filo: passi fatti pieni, passi da fare tratteggiati. */
function Sequenza({ passo }: { passo: number }) {
  return (
    <span className="flex shrink-0 items-center" aria-hidden>
      {DEMO.map((_, i) => (
        <span key={i} className="flex items-center">
          {i > 0 && <span className="h-px w-2.5 md:w-3.5" style={i < passo ? { background: MENTA } : { borderTop: "1px dashed rgba(255,255,255,0.28)" }} />}
          <span
            className={cn("rounded-full transition-[background-color,box-shadow] duration-300", i === passo - 1 ? "size-[9px]" : "size-[7px]")}
            style={i < passo - 1 ? { background: MENTA } : i === passo - 1 ? { background: "#fff", boxShadow: "0 0 0 3px rgba(184,216,197,0.3)" } : { boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.32)" }}
          />
        </span>
      ))}
    </span>
  );
}

/**
 * Scena dell'ecosistema (sezione 5 del sito): l'organismo vero del gestionale in modalità dimostrativa.
 * Riproduce in ciclo la telefonata di Maria; è una simulazione e lo dichiara sempre ("Dimostrazione simulata").
 * In basso avanza la sequenza delle operazioni; passando su un modulo compaiono cosa fa e cosa non fa.
 * Sotto i 720px l'organismo mantiene una misura leggibile e si scorre in orizzontale, partendo dal centro.
 */
export function EcosystemScene() {
  const [frase, setFrase] = useState<{ testo: string; passo: number } | null>(null);
  const [sopra, setSopra] = useState<Nodo | null>(null);
  const [fisso, setFisso] = useState<Nodo | null>(null);
  const onFrase = useCallback((testo: string, passo: number) => setFrase({ testo, passo }), []);
  const centra = useCallback((el: HTMLDivElement | null) => {
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);
  const nodo = sopra ?? fisso;
  const scheda = nodo ? NODI[nodo] : null;

  return (
    <div className="relative overflow-hidden rounded-field border border-white/10">
      <div
        ref={centra}
        className="overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onPointerOver={(e) => setSopra(nodoDa(e.target))}
        onPointerLeave={() => setSopra(null)}
        onFocus={(e) => setSopra(nodoDa(e.target))}
        onBlur={() => setSopra(null)}
        onClick={(e) => {
          const n = nodoDa(e.target);
          setFisso((f) => (n && f !== n ? n : null));
        }}
      >
        <OrganismoDemo className="mx-auto w-full min-w-[720px] max-w-[1080px] py-3 md:py-5" onFrase={onFrase} />
      </div>
      {/* Sfumature ai bordi: su schermi stretti indicano che la scena continua di lato. */}
      <span className="pointer-events-none absolute left-0 top-0 h-[calc(100%-120px)] w-7 bg-gradient-to-r from-night to-transparent md:hidden" aria-hidden />
      <span className="pointer-events-none absolute right-0 top-0 h-[calc(100%-120px)] w-7 bg-gradient-to-l from-night to-transparent md:hidden" aria-hidden />

      <div className="grid gap-x-10 gap-y-3 border-t border-white/10 px-5 py-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:px-7">
        <span className="text-[12.5px] text-white/55">Dimostrazione simulata</span>
        <div className="flex min-h-[76px] items-center md:min-h-[48px]">
          <AnimatePresence mode="wait" initial={false}>
            {scheda ? (
              <motion.div key={nodo} aria-live="polite" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                <p className="text-[15px] leading-snug text-white/90">
                  <span className="mr-2 font-semibold text-white">{scheda.nome}</span>
                  {scheda.fa}
                </p>
                <p className="mt-1 text-[13.5px] leading-snug text-white/55">{scheda.nonFa}</p>
              </motion.div>
            ) : (
              <motion.div key="sequenza" className="flex flex-wrap items-center gap-x-5 gap-y-2.5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                <Sequenza passo={frase?.passo ?? 0} />
                <AnimatePresence mode="wait" initial={false}>
                  {frase && (
                    <motion.p key={frase.passo} className="text-[15px] leading-snug text-white/90" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                      {frase.testo}
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
