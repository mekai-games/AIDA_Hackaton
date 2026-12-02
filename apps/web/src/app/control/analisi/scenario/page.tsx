"use client";
import { ArrowLeft, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { D, E, passo } from "@/components/aida/motion";
import { Pagina } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

interface Scenario {
  label: string;
  people: number;
  hypotheses: { key: string; label: string; value: number; source: string }[];
  daily: { day: number; aida: number; letter: number }[];
  byChannel: Record<string, number>;
  districts: { district: string; people: number; reachedLetter: number; reachedAida: number; baseline: number; prudent: number; favorable: number }[];
  totals: { letter: number; aida: number };
}
const CANALE: Record<string, string> = { lettera: "con la lettera", sms: "con un SMS", voce: "con una telefonata", farmacia: "tramite farmacia o medico", volontario: "tramite un volontario" };
const num = (v: number) => String(v).replace(".", ",");

export default function ScenarioPage() {
  const [s, setS] = useState<Scenario | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setS(await api<Scenario>("/simulation", { method: "POST", json: {} }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pagina title="Scenario a 20 giorni" actions={<Link href="/control/analisi" className="inline-flex items-center gap-1.5 rounded-control px-3 py-2 text-[14px] text-ink-2 hover:bg-calm hover:text-ink"><ArrowLeft className="size-4" />Analisi</Link>}>
      <p className="-mt-5 inline-flex items-center gap-2 rounded-full bg-calm px-3.5 py-1.5 text-[13px] font-medium text-ink-2"><span className="size-1.5 rounded-full bg-thread" />Scenario con ipotesi dichiarate, non previsione</p>

      {!s ? (
        <div className="mt-12 max-w-2xl">
          <h2 className="font-display text-[32px] font-semibold leading-[1.16] tracking-[-0.03em]">Cosa cambierebbe in venti giorni se Aida seguisse ogni invito, invece della sola lettera?</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-2">Il calcolo usa le persone delle campagne attive e ipotesi scritte in chiaro. Nessuno viene contattato.</p>
          <Button size="lg" className="mt-7" disabled={busy} onClick={run}>{busy && <Loader2 className="animate-spin" />}Calcola lo scenario</Button>
          {err && <p className="mt-3 text-[13.5px] text-crit">{err}</p>}
        </div>
      ) : (
        <>
          <motion.h2 {...passo(0)} className="mt-10 max-w-3xl font-display text-[32px] font-semibold leading-[1.16] tracking-[-0.03em]">
            In venti giorni Aida raggiungerebbe <Cifra value={s.totals.aida} className="text-accent" /> persone su {s.people}.
          </motion.h2>
          <motion.p {...passo(1)} className="mt-1 max-w-3xl font-display text-[32px] font-semibold leading-[1.16] tracking-[-0.03em] text-ink-3">
            Con la sola lettera, <Cifra value={s.totals.letter} className="text-ink" />.
          </motion.p>
          <motion.div {...passo(2)} className="mt-10"><Curve s={s} /></motion.div>

          <motion.p {...passo(3)} className="mt-8 max-w-3xl text-[15px] leading-relaxed text-ink-2">
            Raggiunte {Object.entries(s.byChannel).sort((a, b) => b[1] - a[1]).map(([k, v], i, arr) => <span key={k}>{i > 0 ? (i === arr.length - 1 ? " e " : ", ") : ""}<span className="font-semibold text-ink tabular">{v}</span> {CANALE[k] ?? k}</span>)}.
          </motion.p>

          <section className="mt-14">
            <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Per distretto</h3>
            <ul className="mt-3">
              {s.districts.map((x) => (
                <li key={x.district} className="grid grid-cols-[170px_minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-x-8 border-b border-line py-4">
                  <div><p className="text-[15.5px] font-medium">{x.district}</p><p className="text-[12.5px] text-ink-3 tabular">{x.people} persone</p></div>
                  <p className="text-[14px] text-ink-2 tabular">raggiunte <span className="text-ink-3">{x.reachedLetter}</span> <span className="mx-1 text-ink-3">→</span> <span className="cifra text-[17px] font-semibold text-ink">{x.reachedAida}</span></p>
                  <p className="text-[13.5px] text-ink-3 tabular">adesione oggi {num(x.baseline)}% · ipotesi prudente <span className="text-ink-2">{num(x.prudent)}%</span> · favorevole <span className="text-ink-2">{num(x.favorable)}%</span></p>
                </li>
              ))}
            </ul>
          </section>

          <details className="group mt-12 max-w-3xl">
            <summary className="cursor-pointer list-none text-[15px] font-semibold marker:hidden">Le ipotesi usate <span className="ml-1 font-normal text-ink-3 group-open:hidden">mostra</span><span className="ml-1 hidden font-normal text-ink-3 group-open:inline">nascondi</span></summary>
            <ul className="mt-3 divide-y divide-line">
              {s.hypotheses.map((h) => (
                <li key={h.key} className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1.1fr)] items-baseline gap-x-6 py-2.5 text-[13.5px]">
                  <span>{h.label}</span>
                  <span className="cifra text-right font-semibold">{h.value <= 1 ? `${Math.round(h.value * 100)}%` : `+${num(h.value)}`}</span>
                  <span className="text-ink-3">{h.source}</span>
                </li>
              ))}
            </ul>
          </details>
          <div className="mt-8"><Button variant="secondary" disabled={busy} onClick={run}>{busy && <Loader2 className="animate-spin" />}Ricalcola</Button></div>
        </>
      )}
    </Pagina>
  );
}

/** Due fili nel tempo: tratteggiato = sola lettera, pieno = con Aida. */
function Curve({ s }: { s: Scenario }) {
  const reduce = useReducedMotion();
  const W = 1000;
  const H = 300;
  const P = { l: 8, r: 150, t: 30, b: 34 };
  const x = (day: number) => P.l + ((day - 1) / 19) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / s.people) * (H - P.t - P.b);
  const linea = (k: "aida" | "letter") => s.daily.map((d, i) => `${i ? "L" : "M"}${x(d.day).toFixed(1)},${y(d[k]).toFixed(1)}`).join(" ");
  const fine = s.daily[s.daily.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Persone raggiunte in venti giorni: ${fine.aida} con Aida, ${fine.letter} con la sola lettera, su ${s.people}`}>
      <line x1={P.l} y1={y(s.people)} x2={W - P.r} y2={y(s.people)} stroke="var(--c-line-strong)" strokeWidth={1} strokeDasharray="2 6" />
      <text x={P.l} y={y(s.people) - 8} fontSize={13} fill="var(--c-text-tertiary)">tutte le {s.people} persone invitate</text>
      <line x1={P.l} y1={H - P.b} x2={W - P.r} y2={H - P.b} stroke="var(--c-line)" strokeWidth={1} />
      {[1, 5, 10, 15, 20].map((d) => <text key={d} x={x(d)} y={H - 10} fontSize={13} textAnchor={d === 1 ? "start" : "middle"} fill="var(--c-text-tertiary)">{d === 1 ? "giorno 1" : d}</text>)}
      <path d={linea("letter")} fill="none" stroke="var(--c-line-strong)" strokeWidth={2.5} strokeDasharray="2 8" strokeLinecap="round" />
      <motion.path d={linea("aida")} fill="none" stroke="var(--c-accent)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: E.arrivo }} />
      <motion.g initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 1.2, duration: D.media }}>
        <circle cx={x(20)} cy={y(fine.aida)} r={6.5} fill="var(--c-accent)" />
        <text x={x(20) + 14} y={y(fine.aida) + 1} fontSize={22} fontWeight={600} fill="var(--c-text)" fontFamily="var(--font-display)">{fine.aida}</text>
        <text x={x(20) + 14} y={y(fine.aida) + 18} fontSize={13} fill="var(--c-text-tertiary)">con Aida</text>
        <circle cx={x(20)} cy={y(fine.letter)} r={5} fill="var(--c-surface)" stroke="var(--c-line-strong)" strokeWidth={2} />
        <text x={x(20) + 14} y={y(fine.letter) + 1} fontSize={22} fontWeight={600} fill="var(--c-text-secondary)" fontFamily="var(--font-display)">{fine.letter}</text>
        <text x={x(20) + 14} y={y(fine.letter) + 18} fontSize={13} fill="var(--c-text-tertiary)">solo lettera</text>
      </motion.g>
    </svg>
  );
}
