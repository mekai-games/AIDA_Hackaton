"use client";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { D, E, SCARTO } from "@/components/aida/motion";
import { ScenaFili } from "./ScenaFili";

const TITOLO = ["La", "prevenzione", "che", "fa", "il", "primo", "passo."];

export function Hero() {
  const reduce = useReducedMotion();
  return (
    <section className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <div className="site-wrap pt-[clamp(104px,15vh,160px)]">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-sage-strong">Intelligenza artificiale al servizio della prevenzione</p>
        <h1 className="mt-5 font-display font-bold leading-[0.94] tracking-[-0.045em] text-teal-ink text-[clamp(42px,11.4vw,64px)] md:text-[clamp(64px,7.4vw,112px)]" aria-label="La prevenzione che fa il primo passo.">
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
          <p className="mt-6 max-w-[40rem] text-[17px] leading-[1.55] text-ink-2 md:mt-7 md:text-[20px] md:leading-[1.5]">
            Aida connette persone, istituzioni e associazioni attraverso un ecosistema intelligente che rende la prevenzione più accessibile e accompagna ogni cittadino nel proprio percorso.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Link href="/accesso" className="inline-flex h-[52px] items-center rounded-control bg-teal px-6 text-[16px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-teal-deep active:scale-[0.98]">
              Esplora la piattaforma
            </Link>
            <a href="#ecosistema" className="text-[16px] font-medium text-teal underline decoration-thread decoration-[1.5px] underline-offset-[6px] transition-colors hover:decoration-teal">
              Scopri l&apos;ecosistema
            </a>
          </div>
        </motion.div>
      </div>
      <ScenaFili className="mt-10 min-h-[220px] flex-1 md:mt-8 md:min-h-[280px] md:max-h-[440px]" />
    </section>
  );
}
