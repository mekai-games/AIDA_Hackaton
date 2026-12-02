"use client";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState } from "react";
import { NODI, type Nodo } from "@/components/aida/organismo/geometria";
import { OrganismoDemo } from "@/components/aida/organismo/OrganismoDemo";
import { D, E } from "@/components/aida/motion";
import { DEMO } from "@/lib/organismo";
import { cn } from "@/lib/utils";

const FILO = "#3E8C79";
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
          {i > 0 && <span className="h-px w-2.5 md:w-3.5" style={i < passo ? { background: FILO } : { borderTop: "1px dashed rgba(16,41,39,0.28)" }} />}
          <span
            className={cn("rounded-full transition-[background-color,box-shadow] duration-300", i === passo - 1 ? "size-[9px]" : "size-[7px]")}
            style={i < passo - 1 ? { background: FILO } : i === passo - 1 ? { background: "#214E4B", boxShadow: "0 0 0 3px rgba(98,157,140,0.3)" } : { boxShadow: "inset 0 0 0 1px rgba(16,41,39,0.3)" }}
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
 * Nessun riquadro: poggia sullo sfondo unico del sito, in tono chiaro.
 * La larghezza segue l'altezza dello schermo (1200×640 è il rapporto dell'organismo): la sezione entra intera.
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
    <div className="relative">
      <div
        ref={centra}
        className="overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_28px,black_calc(100%_-_28px),transparent)] [scrollbar-width:none] md:[mask-image:none] [&::-webkit-scrollbar]:hidden"
        onPointerOver={(e) => setSopra(nodoDa(e.target))}
        onPointerLeave={() => setSopra(null)}
        onFocus={(e) => setSopra(nodoDa(e.target))}
        onBlur={() => setSopra(null)}
        onClick={(e) => {
          const n = nodoDa(e.target);
          setFisso((f) => (n && f !== n ? n : null));
        }}
      >
        <OrganismoDemo tono="giorno" className="mx-auto w-full min-w-[720px] max-w-[min(1080px,calc((100svh_-_360px)_*_1.875))] py-2 md:py-3" onFrase={onFrase} />
      </div>
      <div className="grid gap-x-10 gap-y-3 border-t border-line py-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
        <span className="text-[12.5px] text-ink-3">Dimostrazione simulata</span>
        <div className="flex min-h-[76px] items-center md:min-h-[48px]">
          <AnimatePresence mode="wait" initial={false}>
            {scheda ? (
              <motion.div key={nodo} aria-live="polite" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                <p className="text-[15px] leading-snug text-ink-2">
                  <span className="mr-2 font-semibold text-ink">{scheda.nome}</span>
                  {scheda.fa}
                </p>
                <p className="mt-1 text-[13.5px] leading-snug text-ink-3">{scheda.nonFa}</p>
              </motion.div>
            ) : (
              <motion.div key="sequenza" className="flex flex-wrap items-center gap-x-5 gap-y-2.5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
                <Sequenza passo={frase?.passo ?? 0} />
                <AnimatePresence mode="wait" initial={false}>
                  {frase && (
                    <motion.p key={frase.passo} className="text-[15px] leading-snug text-ink-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: D.breve, ease: E.passo }}>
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
