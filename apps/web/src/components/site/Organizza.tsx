"use client";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { FiloCampagna, FiloStato, parolaStato } from "@/components/aida/Filo";
import { PresenzaAida } from "@/components/aida/PresenzaAida";
import { D, E, S } from "@/components/aida/motion";
import { cn } from "@/lib/utils";

/**
 * Per chi organizza: anteprima interattiva del gestionale, costruita con i componenti veri
 * (frase-cifra, filo della campagna, filo di stato) e dati illustrativi dichiarati.
 */
const TAPPE = [
  { key: "p", label: "presentate", value: 32 },
  { key: "c", label: "confermate", value: 76 },
  { key: "r", label: "raggiunte", value: 105 },
];

const VISTE = [
  { key: "oggi", label: "Oggi", riga: "Cosa fare adesso, in due frasi." },
  { key: "persone", label: "Persone", riga: "Ogni persona, il suo filo." },
  { key: "dalvivo", label: "Aida dal vivo", riga: "Aida al lavoro, passo dopo passo." },
] as const;
type Vista = (typeof VISTE)[number]["key"];

const PERSONE = [
  { nome: "Maria Rossi", stato: "inviato" },
  { nome: "Giulia Conti", stato: "raggiunta" },
  { nome: "Grazia Bellini", stato: "confermato" },
];

const entra = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: D.media, ease: E.arrivo } };

function VistaOggi() {
  return (
    <motion.div key="oggi" {...entra} className="flex h-full flex-col justify-center px-7 py-8 md:px-12">
      <p className="font-display text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] text-teal-ink md:text-[28px]">
        <motion.span layoutId="cifra-da-raggiungere" className="mr-3 inline-block align-baseline text-[56px] leading-none text-teal md:text-[76px]" transition={S.morbida}>
          <Cifra value={84} />
        </motion.span>
        persone aspettano un contatto.
      </p>
      <p className="mt-3 font-display text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] text-ink-2 md:text-[28px]">
        <Cifra value={76} className="mr-3 text-[56px] leading-none md:text-[76px]" />
        appuntamenti confermati.
      </p>
      {/* Sotto i 640px le etichette del filo si accavallano: filo compatto e legenda a parte. */}
      <FiloCampagna className="mt-10 hidden sm:block" total={200} tappe={TAPPE} />
      <div className="mt-9 sm:hidden">
        <FiloCampagna compact total={200} tappe={TAPPE} />
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-3">
          {[...TAPPE, { key: "t", label: "inviti", value: 200 }].map((t) => (
            <span key={t.key} className="whitespace-nowrap">
              <span className="cifra mr-1 text-[15px] font-semibold text-ink">{t.value}</span>
              {t.label}
            </span>
          ))}
        </p>
      </div>
    </motion.div>
  );
}

function VistaPersone() {
  return (
    <motion.div key="persone" {...entra} className="flex h-full flex-col justify-center px-7 py-8 md:px-12">
      <p className="flex items-baseline gap-3 text-[16px] text-ink-2">
        <motion.span layoutId="cifra-da-raggiungere" className="inline-block text-[34px] leading-none text-teal" transition={S.morbida}>
          <Cifra value={84} />
        </motion.span>
        da raggiungere
      </p>
      <ul className="mt-6">
        {PERSONE.map((x, i) => (
          <motion.li key={x.nome} className="flex items-center gap-4 border-t border-line py-4 last:border-b md:gap-6" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.media, ease: E.arrivo, delay: 0.08 + i * 0.05 }}>
            <span className="w-[6.75rem] shrink-0 text-[16px] font-medium text-teal-ink sm:w-[8.5rem] md:w-44 md:text-[17px]">{x.nome}</span>
            <FiloStato status={x.stato} width={112} />
            <span className="hidden text-[14px] text-ink-3 sm:block">{parolaStato(x.stato)}</span>
            {i === 0 && <span className="ml-auto hidden rounded-control bg-teal px-3.5 py-2 text-[14px] font-medium text-white sm:block">Chiama</span>}
          </motion.li>
        ))}
      </ul>
    </motion.div>
  );
}

function VistaDalVivo() {
  const reduce = useReducedMotion();
  const celle = [
    { x: 150, y: 96 }, { x: 132, y: 190 }, { x: 204, y: 268 },
    { x: 384, y: 86 }, { x: 420, y: 186 }, { x: 352, y: 272 },
  ];
  return (
    <motion.div key="dalvivo" {...entra} className="relative h-full bg-night">
      <p className="absolute left-7 top-6 text-[15px] text-white/80 md:left-10">Sta parlando con Maria</p>
      <svg viewBox="0 0 560 360" className="absolute inset-0 size-full" aria-hidden>
        <ellipse cx={280} cy={186} rx={212} ry={148} fill="none" stroke="#8CCBB6" strokeOpacity={0.35} strokeWidth={1.5} />
        {celle.map((c, i) => (
          <g key={i}>
            <line x1={280} y1={186} x2={c.x} y2={c.y} stroke="#8CCBB6" strokeOpacity={i === 0 || i === 4 ? 0.55 : 0.12} strokeWidth={1.25} />
            <rect x={c.x - 17} y={c.y - 17} width={34} height={34} rx={9} fill={i === 0 || i === 4 ? "#1E4744" : "#16302E"} stroke="#8CCBB6" strokeOpacity={i === 0 || i === 4 ? 0.9 : 0.25} strokeWidth={1.25} transform={`rotate(-6 ${c.x} ${c.y})`} />
          </g>
        ))}
        {/* impulso: entra dal telefono, attraversa la membrana, raggiunge un modulo e poi Aida */}
        <line x1={18} y1={150} x2={72} y2={132} stroke="#EF9C89" strokeOpacity={0.5} strokeWidth={1.25} strokeDasharray="2 6" strokeLinecap="round" />
        {!reduce && (
          <motion.circle r={5} fill="#EF9C89" initial={{ x: 18, y: 150, opacity: 0 }} animate={{ x: [18, 72, 150, 280, 420], y: [150, 132, 96, 186, 186], opacity: [0, 1, 1, 1, 0] }} transition={{ duration: 3.6, times: [0, 0.2, 0.45, 0.75, 1], repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut" }} />
        )}
      </svg>
      <span className="absolute left-1/2 top-[51.6%] -translate-x-1/2 -translate-y-1/2">
        <PresenzaAida state={reduce ? "riposo" : "comunicazione"} size={48} tone="notte" />
      </span>
    </motion.div>
  );
}

export function Organizza() {
  const [vista, setVista] = useState<Vista>("oggi");
  const corrente = VISTE.find((v) => v.key === vista)!;
  return (
    <section id="istituzioni" className="site-anchor py-24 md:py-40" aria-label="Per le istituzioni">
      <div className="mx-3 overflow-hidden rounded-field bg-teal text-white md:mx-[clamp(44px,4.6vw,76px)]">
        <div className="site-wrap grid grid-cols-[minmax(0,1fr)] items-center gap-12 py-16 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="min-w-0">
            <h2 className="site-title text-[36px] md:text-[52px]">Sai chi è stato raggiunto. E chi no.</h2>
            <LayoutGroup id="viste-gestionale">
              <div className="mt-9 inline-flex rounded-full bg-white/10 p-1" role="tablist" aria-label="Viste del gestionale">
                {VISTE.map((v) => (
                  <button key={v.key} role="tab" aria-selected={vista === v.key} onClick={() => setVista(v.key)} className={cn("relative h-10 rounded-full px-4 text-[15px] font-medium transition-colors duration-200", vista === v.key ? "text-teal" : "text-white/80 hover:text-white")}>
                    {vista === v.key && <motion.span layoutId="linguetta" className="absolute inset-0 rounded-full bg-white" transition={S.morbida} />}
                    <span className="relative">{v.label}</span>
                  </button>
                ))}
              </div>
            </LayoutGroup>
            <div className="mt-5 h-7 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.p key={vista} className="text-[18px] text-white/85" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: D.breve, ease: E.passo }}>
                  {corrente.riga}
                </motion.p>
              </AnimatePresence>
            </div>
            <Link href="/accesso" className="mt-9 inline-flex h-[52px] items-center rounded-control bg-white px-6 text-[16px] font-medium text-teal transition-transform duration-150 active:scale-[0.98]">
              Accedi al Control Center
            </Link>
          </div>
          <div className="min-w-0">
            <LayoutGroup id="anteprima-gestionale">
              <div className="relative h-[380px] overflow-hidden rounded-sheet bg-ivory text-ink shadow-sopra md:h-[430px]" role="tabpanel" aria-label={`Anteprima: ${corrente.label}`}>
                <AnimatePresence mode="popLayout" initial={false}>
                  {vista === "oggi" && <VistaOggi />}
                  {vista === "persone" && <VistaPersone />}
                  {vista === "dalvivo" && <VistaDalVivo />}
                </AnimatePresence>
              </div>
            </LayoutGroup>
            <p className="mt-3 text-[13px] text-white/60">Anteprima con dati sintetici</p>
          </div>
        </div>
      </div>
    </section>
  );
}
