"use client";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import CountUp from "@/components/reactbits/CountUp";
import { fmtDay, fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Nastro del percorso di prevenzione: l'elemento principale della panoramica.
 * Ogni tratto si restringe in proporzione alle persone che passano alla fase successiva.
 */
export function FunnelRibbon({ steps }: { steps: { key: string; label: string; value: number }[] }) {
  const reduce = useReducedMotion();
  const max = Math.max(1, steps[0]?.value ?? 1);
  const W = 1000;
  const H = 150;
  const seg = W / steps.length;
  const hOf = (v: number) => Math.max(10, (v / max) * (H - 18));
  const path = steps
    .map((s, i) => {
      const h0 = hOf(s.value);
      const h1 = hOf(steps[i + 1]?.value ?? s.value);
      const x0 = i * seg;
      const x1 = x0 + seg;
      const c = (H - h0) / 2;
      const c1 = (H - h1) / 2;
      return { top: `M${x0},${c} L${x0 + seg * 0.62},${c} C${x0 + seg * 0.82},${c} ${x0 + seg * 0.82},${c1} ${x1},${c1}`, bottom: `L${x1},${c1 + h1} C${x0 + seg * 0.82},${c1 + h1} ${x0 + seg * 0.82},${c + h0} ${x0 + seg * 0.62},${c + h0} L${x0},${c + h0} Z`, i };
    });
  const tones = ["var(--aida-mint)", "var(--aida-sage)", "var(--aida-teal)", "var(--aida-teal-deep)"];
  return (
    <div>
      <div className="grid grid-cols-2 gap-y-5 sm:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.key} className={cn("pr-4", i > 0 && "sm:border-l sm:border-line sm:pl-5")}>
            <p className="text-[12.5px] text-ink-3">{s.label}</p>
            <p className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.035em] tabular">
              <CountUp to={s.value} duration={1.1} separator="." />
            </p>
            <p className="mt-1.5 text-[12px] text-ink-3 tabular">{i === 0 ? "100% degli inviti" : `${fmtPct(s.value / max)} degli inviti · ${fmtPct(s.value / Math.max(1, steps[i - 1].value))} della fase prima`}</p>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-5 h-[120px] w-full" preserveAspectRatio="none" role="img" aria-label={`Percorso: ${steps.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
        {path.map((p) => (
          <motion.path
            key={p.i}
            d={`${p.top} ${p.bottom}`}
            fill={tones[p.i]}
            initial={reduce ? false : { opacity: 0, scaleX: 0.92 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.7, delay: p.i * 0.12, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: `${p.i * seg}px 50%` }}
          />
        ))}
        {!reduce &&
          [0, 1, 2].map((k) => (
            <motion.circle key={k} r="2.4" cy={H / 2} fill="white" opacity={0.75} initial={{ cx: 0 }} animate={{ cx: [0, W] }} transition={{ duration: 6, repeat: Infinity, delay: k * 2, ease: "linear" }} />
          ))}
      </svg>
    </div>
  );
}

const tooltipStyle = { borderRadius: 10, border: "1px solid var(--c-line)", background: "var(--c-surface)", fontSize: 12.5, boxShadow: "var(--sh-md)", color: "var(--c-text)" };

export function TrendChart({ data }: { data: { day: string; confirmed: number; reached: number }[] }) {
  return (
    <div className="h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="gConf" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--aida-teal)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--aida-teal)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--c-line)" strokeDasharray="2 4" />
          <XAxis dataKey="day" tickFormatter={(d) => fmtDay(d)} tick={{ fontSize: 11, fill: "var(--c-text-tertiary)" }} axisLine={false} tickLine={false} minTickGap={36} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--c-text-tertiary)" }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => fmtDay(String(d))} formatter={(v, n) => [v as number, n === "confirmed" ? "Conferme" : "Persone raggiunte"]} />
          <Area type="monotone" dataKey="reached" stroke="var(--aida-sage)" strokeWidth={1.6} fill="transparent" strokeDasharray="4 3" animationDuration={900} />
          <Area type="monotone" dataKey="confirmed" stroke="var(--aida-teal)" strokeWidth={2} fill="url(#gConf)" animationDuration={900} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChannelBars({ data }: { data: { channel: string; label: string; attempts: number; answered: number; rate: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.attempts));
  return (
    <ul className="space-y-3">
      {data.map((d, i) => (
        <li key={d.channel}>
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-ink-2">{d.label}</span>
            <span className="tabular text-ink-3">
              {fmtInt(d.attempts)} {d.channel === "lettera" ? "lettere" : "contatti"} · <span className="font-medium text-ink">{fmtPct(d.rate)}</span> {d.channel === "lettera" ? "recapitate" : "risposte"}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken">
            <motion.div className="relative h-full rounded-full bg-mint" initial={{ width: 0 }} animate={{ width: `${(d.attempts / max) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.05 }}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-teal" style={{ width: `${d.rate * 100}%` }} />
            </motion.div>
          </div>
        </li>
      ))}
    </ul>
  );
}

const DISTRICTS = ["Centro", "Periferia Est", "Colline", "Litorale"];
const DCOL: Record<string, string> = { Centro: "var(--aida-teal)", "Periferia Est": "var(--aida-sage)", Colline: "var(--aida-coral)", Litorale: "var(--aida-mint)" };

/** `riempi`: il grafico prende l'altezza del contenitore invece di crescere con le categorie. */
export function BarrierChart({ categories, byDistrict, riempi = false }: { categories: { key: string; name: string; n: number }[]; byDistrict: { district: string; key: string; n: number }[]; riempi?: boolean }) {
  const [view, setView] = useState<"categoria" | "distretto">("distretto");
  const rows = categories.filter((c) => c.n > 0).map((c) => {
    const r: Record<string, string | number> = { name: c.name, total: c.n };
    for (const d of DISTRICTS) r[d] = byDistrict.find((x) => x.key === c.key && x.district === d)?.n ?? 0;
    return r;
  });
  return (
    <div className={cn(riempi && "flex h-full flex-col")}>
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-[12px] text-ink-3">
          {view === "distretto" && DISTRICTS.map((d) => (
            <span key={d} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: DCOL[d] }} />{d}</span>
          ))}
        </div>
        <div className="inline-flex rounded-md border border-line p-0.5 text-[12px]" role="tablist">
          {(["distretto", "categoria"] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("rounded-[5px] px-2 py-1 capitalize", view === v ? "bg-accent-soft font-medium text-accent" : "text-ink-3 hover:text-ink")}>
              Per {v}
            </button>
          ))}
        </div>
      </div>
      <div className={cn(riempi && "min-h-0 flex-1")} style={riempi ? undefined : { height: Math.max(180, rows.length * 30 + 20) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barSize={14}>
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 12, fill: "var(--c-text-secondary)" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--c-surface-sunken)" }} />
            {view === "distretto" ? (
              DISTRICTS.map((d, i) => <Bar key={d} dataKey={d} stackId="a" fill={DCOL[d]} radius={i === DISTRICTS.length - 1 ? [0, 4, 4, 0] : 0} animationDuration={700} />)
            ) : (
              <Bar dataKey="total" name="Barriere" radius={[0, 4, 4, 0]} animationDuration={700}>
                {rows.map((r, i) => <Cell key={i} fill={r.name === "Accompagnamento" ? "var(--aida-coral)" : "var(--aida-teal)"} />)}
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
