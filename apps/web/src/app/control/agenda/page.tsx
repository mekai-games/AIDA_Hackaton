"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FiloAttesa } from "@/components/aida/Filo";
import { D, E } from "@/components/aida/motion";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtDayLong } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface A { id: string; title: string; status: string; startsAt: string; day: string; time: string; site: string; citizenId: string; name: string; district: string; confirmedVia: string | null }
interface R { items: A[]; statusCounts: Record<string, number>; sites: { id: string; name: string }[] }
type Stato = "" | "pending" | "confirmed" | "rescheduled" | "cancelled" | "completed";

const PAROLA: Record<string, string> = { pending: "in attesa", confirmed: "confermato", rescheduled: "spostato", cancelled: "disdetto", completed: "svolto" };
const TONO: Record<string, string> = { pending: "bg-wait", confirmed: "bg-ok", rescheduled: "bg-moved", cancelled: "bg-off", completed: "bg-accent" };
const VIA: Record<string, string> = { voce: "al telefono", sms: "via SMS", link: "dal link", app: "dall'app", operatore: "da un operatore", delegato: "dal delegato", assistente: "con l'assistente" };

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function lunedi(d: Date) {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  x.setHours(0, 0, 0, 0);
  return x;
}

export default function Agenda() {
  const now = useNow();
  const [stato, setStato] = useState<Stato>("");
  const [week, setWeek] = useState(() => lunedi(new Date()));
  const [giorno, setGiorno] = useState(() => iso(new Date()));
  const { data, reload } = useApi<R>(`/appointments${stato ? `?status=${stato}` : ""}`);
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
    await api(`/appointments/${id}`, { method: "PATCH", json: { action } });
    void reload(true);
  };
  const c = data?.statusCounts ?? {};

  return (
    <Pagina
      title="Agenda"
      actions={
        <>
          <Button size="icon" variant="ghost" onClick={() => sposta(-1)} aria-label="Settimana precedente"><ChevronLeft /></Button>
          <Button size="sm" variant="ghost" onClick={() => { setWeek(lunedi(new Date())); setGiorno(iso(new Date())); }}>Oggi</Button>
          <Button size="icon" variant="ghost" onClick={() => sposta(1)} aria-label="Settimana successiva"><ChevronRight /></Button>
        </>
      }
    >
      {!data ? <FiloAttesa righe={5} /> : (
        <>
          <div className="grid grid-cols-7 gap-2" role="tablist" aria-label="Giorni della settimana">
            {days.map((d) => {
              const k = iso(d);
              const items = data.items.filter((a) => a.day === k);
              const sel = k === giorno;
              const oggi = now > 0 && k === iso(new Date(now));
              return (
                <button key={k} role="tab" aria-selected={sel} onClick={() => setGiorno(k)} className={cn("rounded-sheet px-3 pb-3 pt-2.5 text-left transition-colors", sel ? "bg-surface shadow-xs" : "hover:bg-calm")}>
                  <span className={cn("text-[12.5px]", oggi ? "font-semibold text-accent" : "text-ink-3")}>{new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric" }).format(d)}{oggi ? " · oggi" : ""}</span>
                  <span className={cn("cifra mt-1 block text-[26px] font-semibold leading-none", items.length ? "text-ink" : "text-ink-3/50")}>{items.length}</span>
                  <span className="mt-2.5 flex h-1 overflow-hidden rounded-full bg-line">
                    {["completed", "confirmed", "rescheduled", "pending", "cancelled"].map((s) => {
                      const n = items.filter((a) => a.status === s).length;
                      return n ? <span key={s} className={TONO[s]} style={{ width: `${(n / items.length) * 100}%` }} /> : null;
                    })}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-line">
            <h2 className="pb-2 font-display text-[20px] font-semibold tracking-[-0.02em] first-letter:uppercase">{fmtDayLong(`${giorno}T12:00:00`)} <span className="ml-1 text-[14px] font-normal text-ink-3">{delGiorno.length} appuntamenti</span></h2>
            <Segmenti value={stato} onChange={setStato} options={[["", "Tutti"], ["pending", "In attesa", c.pending], ["confirmed", "Confermati", c.confirmed], ["rescheduled", "Spostati", c.rescheduled], ["cancelled", "Disdetti", c.cancelled], ["completed", "Svolti", c.completed]]} />
          </div>

          {delGiorno.length === 0 ? (
            <p className="py-14 text-center text-[15px] text-ink-3">Nessun appuntamento in questo giorno.</p>
          ) : (
            <motion.div key={giorno + stato} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: D.media, ease: E.arrivo }}>
              {perSede.map(([sede, items]) => (
                <section key={sede} className="mt-6">
                  <h3 className="mb-1 text-[13px] text-ink-3">{sede} · {items.length}</h3>
                  <ul>
                    {items.map((a) => {
                      const futuro = new Date(a.startsAt).getTime() > now;
                      return (
                        <li key={a.id} className="group grid grid-cols-[64px_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-1 py-3 hover:bg-surface">
                          <span className="cifra text-[16px] font-semibold">{a.time}</span>
                          <Link href={`/control/persone?bucket=tutte&persona=${a.citizenId}`} className="min-w-0 hover:underline">
                            <span className="block truncate text-[15px] font-medium">{a.name}</span>
                            <span className="block truncate text-[12.5px] text-ink-3">{a.title} · {a.district}</span>
                          </Link>
                          <span className="flex items-center gap-2 text-[13.5px] text-ink-2"><span className={cn("size-2 rounded-full", TONO[a.status])} />{PAROLA[a.status]}{a.confirmedVia && a.status !== "pending" ? <span className="text-ink-3">· {VIA[a.confirmedVia] ?? a.confirmedVia}</span> : null}</span>
                          <span className="flex min-w-[168px] justify-end gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                            {a.status === "pending" && futuro && <Button size="sm" variant="soft" onClick={() => act(a.id, "confirm")}>Conferma</Button>}
                            {["confirmed", "rescheduled"].includes(a.status) && !futuro && <Button size="sm" variant="soft" onClick={() => act(a.id, "complete")}>Presente</Button>}
                            {["pending", "confirmed", "rescheduled"].includes(a.status) && <Button size="sm" variant="ghost" onClick={() => act(a.id, "cancel")}>Disdici</Button>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </motion.div>
          )}
        </>
      )}
    </Pagina>
  );
}

