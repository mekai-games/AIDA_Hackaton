"use client";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { D, E, SCARTO } from "@/components/aida/motion";
import { Magnete } from "./Magnete";
import { ScenaFili } from "./ScenaFili";
import { useGpu } from "./SfondoSito";

const TITOLO = ["La", "prevenzione", "che", "fa", "il", "primo", "passo."];

/**
 * Hero: solo il titolo, appoggiato allo sfondo unico della pagina (le tessere scorrono lì dietro).
 * Dove WebGPU manca, sotto al testo torna la scena dei fili in SVG.
 */
export function Hero() {
  const reduce = useReducedMotion();
  const gpu = useGpu();
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden md:min-h-[min(100svh,880px)]">
      <div className="site-wrap flex flex-1 flex-col pt-[clamp(96px,14vh,150px)] md:justify-center md:pb-24 md:pt-24">
        <h1 className="font-display font-[560] leading-[0.98] tracking-[-0.025em] text-teal-ink text-[clamp(42px,11.4vw,64px)] md:text-[clamp(64px,7.4vw,112px)]" aria-label="La prevenzione che fa il primo passo.">
          {TITOLO.map((w, i) => (
            <span key={i} aria-hidden>
              <motion.span
                className="inline-block will-change-transform"
                initial={reduce ? false : { opacity: 0, y: 18, filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: D.ampia, ease: E.arrivo, delay: 0.05 + i * SCARTO * 1.6 }}
              >
                {w}
              </motion.span>
              {i === 1 ? <br className="hidden md:block" /> : " "}
            </span>
          ))}
        </h1>
        <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.ampia, ease: E.arrivo, delay: 0.55 }}>
          <p className="mt-6 max-w-[34rem] text-[17px] leading-[1.55] text-ink-2 md:mt-7 md:text-[20px] md:leading-[1.5]">
            Aida porta ogni invito allo screening fino alla persona: chiama, prenota, accompagna.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Magnete>
              <Link href="/accesso" className="inline-flex h-[52px] items-center rounded-control bg-teal px-6 text-[16px] font-medium text-white shadow-[0_14px_30px_-16px_rgba(16,41,39,0.6)] transition-[background-color,transform] duration-150 hover:bg-teal-deep active:scale-[0.98]">
                Esplora la piattaforma
              </Link>
            </Magnete>
            <a href="#cittadini" className="text-[16px] font-medium text-teal underline decoration-thread decoration-[1.5px] underline-offset-[6px] transition-colors hover:decoration-teal">
              Come funziona
            </a>
          </div>
        </motion.div>
      </div>
      {!gpu && <ScenaFili className="mt-6 min-h-[200px] flex-1 md:absolute md:inset-x-0 md:bottom-0 md:h-[38%] md:max-h-[360px]" />}
    </section>
  );
}
