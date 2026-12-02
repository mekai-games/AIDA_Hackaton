"use client";
import { motion, useInView, useReducedMotion, useScroll } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Pitto } from "@/components/aida/Pittogrammi";
import { Tessera } from "@/components/aida/Tessera";
import { cn } from "@/lib/utils";
import { IPhoneFrame } from "./IPhoneFrame";
import { spirale } from "./hooks";

/** Telefono piatto: segnaposto mentre si carica il 3D, e ripiego dove WebGL manca. */
function Piatto({ src = "/mockups/oggi-giulia.png", alt = "" }: { src?: string; alt?: string }) {
  return (
    <div className="grid size-full place-items-center">
      <IPhoneFrame src={src} alt={alt} className="w-[56%]" />
    </div>
  );
}

/** Il telefono in 3D (three.js): caricato solo nel browser, quando serve. */
const Telefono3D = dynamic(() => import("./Telefono3D"), { ssr: false, loading: () => <Piatto /> });

/** Per le persone: l'app (schermate reali dal simulatore, sul telefono in 3D) e, per chi non la usa, telefono fisso e SMS. */
const SCHERMATE = [
  { key: "oggi", label: "Oggi", src: "/mockups/oggi-giulia.png", alt: "Schermata Oggi dell'app Aida Personal" },
  { key: "percorso", label: "Percorso", src: "/mockups/percorso.png", alt: "Schermata Percorso dell'app Aida Personal" },
  { key: "aida", label: "Aida", src: "/mockups/aida.png", alt: "Schermata dell'assistente Aida nell'app" },
];
const DURATA = 4;
const CAVO = spirale(4, 20, 132, 20, { quota: 0.86, raggio: 6, passo: 12 });
const SABATO = new Date("2026-12-05T10:30:00+01:00");

export function Persone() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inVista = useInView(ref, { amount: 0.4 });
  const [attiva, setAttiva] = useState(0);
  const [pausa, setPausa] = useState(false);
  const gira = inVista && !pausa && !reduce;
  const sezione = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: sezione, offset: ["start end", "end start"] });

  useEffect(() => {
    if (!gira) return;
    const t = setInterval(() => setAttiva((a) => (a + 1) % SCHERMATE.length), DURATA * 1000);
    return () => clearInterval(t);
  }, [gira, attiva]);

  return (
    <section ref={sezione} id="cittadini" className="site-anchor py-8 md:py-16" aria-label="Per i cittadini">
      <div ref={ref} className="site-wrap grid items-center gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-16" onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)} onFocus={() => setPausa(true)} onBlur={() => setPausa(false)}>
        <div className="relative mx-auto aspect-[460/700] w-full max-w-[320px] md:max-w-[460px]">
          <Telefono3D
            className="absolute inset-0"
            schermate={SCHERMATE.map((x) => x.src)}
            attiva={attiva}
            scorrimento={scrollYProgress}
            fermo={Boolean(reduce)}
            piatto={<Piatto src={SCHERMATE[attiva].src} alt={SCHERMATE[attiva].alt} />}
          />
          <p className="sr-only" aria-live="polite">{SCHERMATE[attiva].alt}</p>
        </div>
        <div>
          <h2 className="site-title text-[36px] text-teal-ink md:text-[52px]">Il tuo percorso, sempre con te.</h2>
          <div className="mt-7 md:mt-9" role="tablist" aria-label="Schermate dell'app">
            {SCHERMATE.map((s, i) => {
              const on = i === attiva;
              return (
                <button key={s.key} role="tab" aria-selected={on} onClick={() => setAttiva(i)} className="group relative block w-full max-w-[30rem] border-t border-line py-5 text-left last:border-b">
                  <span className={cn("font-display text-[26px] font-semibold tracking-[-0.025em] transition-colors duration-200 md:text-[30px]", on ? "text-teal-ink" : "text-ink-3 group-hover:text-ink-2")}>{s.label}</span>
                  {on && (
                    <motion.span key={`${s.key}-${gira}`} className="absolute inset-x-0 -top-px h-[2px] origin-left bg-teal" initial={{ scaleX: gira ? 0 : 1 }} animate={{ scaleX: 1 }} transition={{ duration: gira ? DURATA : 0, ease: "linear" }} aria-hidden />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-10 font-display text-[21px] font-semibold tracking-[-0.02em] text-teal-ink">Senza smartphone funziona lo stesso</p>
          <div className="mt-6 flex flex-wrap gap-x-14 gap-y-8">
            <div>
              <div className="flex h-[76px] items-center gap-2 text-teal">
                <span className="grid size-14 place-items-center rounded-full bg-surface">
                  <Pitto name="telefono" size={26} />
                </span>
                <svg width={140} height={40} viewBox="0 0 140 40" aria-hidden>
                  <path d={CAVO} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx={134} cy={20} r={4.5} fill="currentColor" />
                </svg>
              </div>
              <p className="mt-3 text-[15px] text-ink-2">Aida chiama, con calma</p>
            </div>
            <div>
              <div className="flex h-[76px] items-center gap-4">
                <span className="grid h-[76px] w-[122px] place-items-center rounded-[14px] border-2 border-teal-ink bg-surface">
                  <span className="flex items-center gap-2.5">
                    <Tessera date={SABATO} size={36} />
                    <span className="rounded-[7px] bg-teal px-2.5 py-1.5 text-[12px] font-semibold text-white">Confermo</span>
                  </span>
                </span>
              </div>
              <p className="mt-3 text-[15px] text-ink-2">Un tocco per confermare</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
