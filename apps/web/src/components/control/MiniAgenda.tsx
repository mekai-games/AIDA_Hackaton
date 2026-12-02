"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FiloAttesa } from "@/components/aida/Filo";
import { D, E } from "@/components/aida/motion";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtDayLong } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface A { id: string; title: string; status: string; startsAt: string; day: string; time: string; site: string; citizenId: string; name: string; district: string; confirmedVia: string | null }
interface R { items: A[]; statusCounts: Record<string, number> }

const PAROLA: Record<string, string> = { pending: "in attesa", confirmed: "confermato", rescheduled: "spostato", cancelled: "disdetto", completed: "svolto" };
const TONO: Record<string, string> = { pending: "bg-wait", confirmed: "bg-ok", rescheduled: "bg-moved", cancelled: "bg-off", completed: "bg-accent" };
const VIA: Record<string, string> = { voce: "al telefono", sms: "via SMS", link: "dal link", app: "dall'app", operatore: "da un operatore", delegato: "dal delegato", assistente: "con l'assistente" };
const ORDINE = ["completed", "confirmed", "rescheduled", "pending", "cancelled"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function lunedi(d: Date) {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  x.setHours(0, 0, 0, 0);
  return x;
}

/** L'agenda di una sola campagna: la settimana in una riga, il giorno scelto per sede. */
export function MiniAgenda({ campaignId, puoGestire }: { campaignId: string; puoGestire: boolean }) {
  const now = useNow();
  const [week, setWeek] = useState(() => lunedi(new Date()));
  const [giorno, setGiorno] = useState(() => iso(new Date()));
  const [errore, setErrore] = useState<string | null>(null);
  const fine = useMemo(() => { const d = new Date(week); d.setDate(d.getDate() + 7); return d; }, [week]);
  const { data, reload } = useApi<R>(`/appointments?campaignId=${campaignId}&from=${encodeURIComponent(week.toISOString())}&to=${encodeURIComponent(fine.toISOString())}`);
  useLiveRefresh(reload, (e) => e.type.startsWith("appointment"));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(week); d.setDate(d.getDate() + i); return d; }), [week]);
  const delGiorno = useMemo(() => (data?.items ?? []).filter((a) => a.day === giorno), [data, giorno]);
  const perSede = useMemo(() => {
    const m = new Map<string, A[]>();
    for (const a of delGiorno) m.set(a.site, [...(m.get(a.site) ?? []), a]);
    return [...m.entries()];
  }, [delGiorno]);
  const sposta = (n: number) => setWeek((w) => { const d = new Date(w); d.setDate(d.getDate() + n * 7); setGiorno(iso(d)); return d; });
  const act = async (id: string, action: "confirm" | "cancel" | "complete") => {
    setErrore(null);
    try {
      await api(`/appointments/${id}`, { method: "PATCH", json: { action } });
    } catch (e) {
      setErrore((e as Error).message);
    }
    void reload(true);
  };
  const c = data?.statusCounts ?? {};
  const totale = data?.items.length ?? 0;
  const etichettaSettimana = `${new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short" }).format(week)} – ${new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short" }).format(new Date(fine.getTime() - 86400000))}`;

  return (
    <section className="mt-16" aria-label="Agenda della campagna">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">Agenda</h2>
          <p className="mt-0.5 text-[13.5px] text-ink-3">
            {etichettaSettimana} · {totale === 0 ? "nessun appuntamento" : <>{totale} appuntamenti{c.confirmed ? `, ${c.confirmed} confermati` : ""}{c.pending ? `, ${c.pending} in attesa` : ""}</>}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => sposta(-1)} aria-label="Settimana precedente"><ChevronLeft /></Button>
          <Button size="sm" variant="ghost" onClick={() => { setWeek(lunedi(new Date())); setGiorno(iso(new Date())); }}>Questa settimana</Button>
          <Button size="icon" variant="ghost" onClick={() => sposta(1)} aria-label="Settimana successiva"><ChevronRight /></Button>
        </div>
      </div>
      {errore && <p role="alert" className="mb-4 rounded-lg bg-crit-soft px-4 py-3 text-[14px] text-crit">{errore}</p>}

      {!data ? <FiloAttesa righe={3} /> : (
        <div className="rounded-sheet bg-surface shadow-xs">
          <div className="grid grid-cols-7 border-b border-line" role="tablist" aria-label="Giorni della settimana">
            {days.map((d) => {
              const k = iso(d);
              const items = data.items.filter((a) => a.day === k);
              const sel = k === giorno;
              const oggi = now > 0 && k === iso(new Date(now));
              return (
                <button key={k} role="tab" aria-selected={sel} onClick={() => setGiorno(k)} className={cn("relative px-3 pb-3 pt-2.5 text-left transition-colors first:rounded-tl-sheet last:rounded-tr-sheet", sel ? "bg-calm" : "hover:bg-sunken")}>
                  <span className={cn("text-[12px]", oggi ? "font-semibold text-accent" : "text-ink-3")}>{new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric" }).format(d)}</span>
                  <span className={cn("cifra mt-0.5 block text-[20px] font-semibold leading-none", items.length ? "text-ink" : "text-ink-3/40")}>{items.length}</span>
                  <span className="mt-2 flex h-[3px] overflow-hidden rounded-full bg-line">
                    {ORDINE.map((s) => {
                      const n = items.filter((a) => a.status === s).length;
                      return n ? <span key={s} className={TONO[s]} style={{ width: `${(n / items.length) * 100}%` }} /> : null;
                    })}
                  </span>
                  {sel && <motion.span layoutId={`giorno-${campaignId}`} className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent" transition={{ duration: D.breve, ease: E.arrivo }} />}
                </button>
              );
            })}
          </div>

          <div className="px-6 pb-4 pt-4">
            <p className="text-[13.5px] font-medium text-ink-2 first-letter:uppercase">{fmtDayLong(`${giorno}T12:00:00`)}</p>
            <AnimatePresence mode="wait">
              <motion.div key={giorno + week.getTime()} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve, ease: E.arrivo }}>
                {delGiorno.length === 0 ? (
                  <p className="py-6 text-[14px] text-ink-3">Nessun appuntamento di questa campagna in questo giorno.</p>
                ) : perSede.map(([sede, items]) => (
                  <div key={sede} className="mt-3">
                    <h3 className="text-[12.5px] text-ink-3">{sede} · {items.length}</h3>
                    <ul>
                      {items.map((a) => {
                        const futuro = new Date(a.startsAt).getTime() > now;
                        return (
                          <li key={a.id} className="group grid grid-cols-[56px_minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-2.5 last:border-0">
                            <span className="cifra text-[15px] font-semibold">{a.time}</span>
                            <Link href={`/control/persone?persona=${a.citizenId}`} className="min-w-0 hover:underline">
                              <span className="block truncate text-[14.5px] font-medium">{a.name}</span>
                              <span className="block truncate text-[12.5px] text-ink-3">{a.title} · {a.district}</span>
                            </Link>
                            <span className="flex items-center gap-2 text-[13px] text-ink-2"><span className={cn("size-2 shrink-0 rounded-full", TONO[a.status])} />{PAROLA[a.status]}{a.confirmedVia && a.status !== "pending" ? <span className="truncate text-ink-3">· {VIA[a.confirmedVia] ?? a.confirmedVia}</span> : null}</span>
                            {puoGestire ? (
                              <span className="flex min-w-[150px] justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                                {a.status === "pending" && futuro && <Button size="sm" variant="soft" onClick={() => act(a.id, "confirm")}>Conferma</Button>}
                                {["confirmed", "rescheduled"].includes(a.status) && !futuro && <Button size="sm" variant="soft" onClick={() => act(a.id, "complete")}>Presente</Button>}
                                {["pending", "confirmed", "rescheduled"].includes(a.status) && <Button size="sm" variant="ghost" onClick={() => act(a.id, "cancel")}>Disdici</Button>}
                              </span>
                            ) : <span />}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      )}
    </section>
  );
}
