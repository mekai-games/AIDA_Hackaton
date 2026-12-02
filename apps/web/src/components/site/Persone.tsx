"use client";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Pitto } from "@/components/aida/Pittogrammi";
import { Tessera } from "@/components/aida/Tessera";
import { D, E } from "@/components/aida/motion";
import { cn } from "@/lib/utils";
import { IPhoneFrame } from "./IPhoneFrame";
import { spirale } from "./hooks";

/** Per le persone: l'app (schermate reali dal simulatore) e, per chi non la usa, telefono fisso e SMS. */
const SCHERMATE = [
  { key: "oggi", label: "Oggi", riga: "Una cosa da fare, un appuntamento.", src: "/mockups/oggi-giulia.png", alt: "Schermata Oggi dell'app Aida Personal" },
  { key: "percorso", label: "Percorso", riga: "I passi fatti, quelli da fare.", src: "/mockups/percorso.png", alt: "Schermata Percorso dell'app Aida Personal" },
  { key: "aida", label: "Aida", riga: "Chiedi a voce, risponde con calma.", src: "/mockups/aida.png", alt: "Schermata dell'assistente Aida nell'app" },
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

  useEffect(() => {
    if (!gira) return;
    const t = setInterval(() => setAttiva((a) => (a + 1) % SCHERMATE.length), DURATA * 1000);
    return () => clearInterval(t);
  }, [gira, attiva]);

  return (
    <section id="cittadini" className="site-anchor py-24 md:py-40" aria-label="Per i cittadini">
      <div ref={ref} className="site-wrap grid items-center gap-14 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-28" onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)} onFocus={() => setPausa(true)} onBlur={() => setPausa(false)}>
        <div className="relative mx-auto w-[262px] md:w-[304px]">
          <IPhoneFrame>
            {SCHERMATE.map((s, i) => (
              <motion.img key={s.key} src={s.src} alt={i === attiva ? s.alt : ""} loading="lazy" className="absolute inset-0 size-full object-cover object-top" initial={false} animate={{ opacity: i === attiva ? 1 : 0 }} transition={{ duration: reduce ? 0 : D.ampia, ease: E.passo }} />
            ))}
          </IPhoneFrame>
        </div>
        <div>
          <h2 className="site-title text-[36px] text-teal-ink md:text-[52px]">Il tuo percorso, sempre con te.</h2>
          <div className="mt-10" role="tablist" aria-label="Schermate dell'app">
            {SCHERMATE.map((s, i) => {
              const on = i === attiva;
              return (
                <button key={s.key} role="tab" aria-selected={on} onClick={() => setAttiva(i)} className="group relative block w-full max-w-[30rem] border-t border-line py-5 text-left last:border-b">
                  <span className={cn("font-display text-[26px] font-semibold tracking-[-0.025em] transition-colors duration-200 md:text-[30px]", on ? "text-teal-ink" : "text-ink-3 group-hover:text-ink-2")}>{s.label}</span>
                  {on && (
                    <motion.span className="mt-1 block text-[17px] text-ink-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.media, ease: E.arrivo }}>
                      {s.riga}
                    </motion.span>
                  )}
                  {on && (
                    <motion.span key={`${s.key}-${gira}`} className="absolute inset-x-0 -top-px h-[2px] origin-left bg-teal" initial={{ scaleX: gira ? 0 : 1 }} animate={{ scaleX: 1 }} transition={{ duration: gira ? DURATA : 0, ease: "linear" }} aria-hidden />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-14 font-display text-[21px] font-semibold tracking-[-0.02em] text-teal-ink">Senza smartphone funziona lo stesso</p>
          <div className="mt-6 flex flex-wrap gap-x-14 gap-y-8">
            <div>
              <div className="flex h-[76px] items-center gap-2 text-teal">
                <span className="grid size-14 place-items-center rounded-full bg-calm">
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
