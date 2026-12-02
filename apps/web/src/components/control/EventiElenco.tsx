"use client";
import { CalendarPlus, Loader2, MapPin } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { passo } from "@/components/aida/motion";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type EventoCC, STATO_EVENTO } from "./eventi";
import { campo } from "./EventoForm";

const EventiMappa = dynamic(() => import("./EventiMappa"), { ssr: false, loading: () => <div className="h-[220px] rounded-sheet bg-sunken" /> });

/** Elenco eventi del Control Center: gli eventi altrui in sola lettura, i propri con pubblica/annulla/genera posti. */
export function EventiElenco({ items, ownOrg, staff, onChanged, evidenza }: { items: EventoCC[]; ownOrg: string | null; staff: boolean; onChanged: () => void; evidenza?: string[] | null }) {
  const [aperto, setAperto] = useState<string | null>(null);
  const [colloca, setColloca] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const stato = async (id: string, status: "published" | "cancelled") => {
    setBusy(id);
    setErr(null);
    try {
      await api(`/prevention-events/${id}`, { method: "PATCH", json: { status } });
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!items.length) return <p className="py-10 text-center text-[15px] text-ink-3">Nessun evento con questi filtri.</p>;
  return (
    <>
      {err && <p className="mb-3 text-[13px] text-crit">{err}</p>}
      <ul>
        {items.map((e, i) => {
          const mio = ownOrg != null && e.organizer.id === ownOrg;
          const st = STATO_EVENTO[e.status];
          return (
            <motion.li key={e.id} {...passo(i)} className={cn("border-b border-line py-5", evidenza?.includes(e.id) && "bg-calm/60 -mx-3 px-3 rounded-control")}>
              <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] text-ink-3">{e.topicLabel} · {e.kindLabel} · {e.organizer.name}</p>
                  <h3 className="mt-0.5 text-[16px] font-semibold leading-snug">{e.title}</h3>
                  <p className="mt-1 text-[13px] text-ink-2 first-letter:uppercase">{e.dateLabel} · {e.place.name}{e.place.lat == null && <span className="text-crit"> · senza posizione</span>}</p>
                </div>
                <div className="text-right">
                  <p className="flex items-center justify-end gap-2 text-[13px] text-ink-2"><span className={cn("size-2 rounded-full", st.punto)} />{st.parola}</p>
                  <p className="mt-1 text-[13.5px] tabular text-ink">{e.availability.label}</p>
                </div>
              </div>
              {mio && e.status !== "cancelled" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {e.status === "draft" && <Button size="sm" disabled={busy === e.id} onClick={() => void stato(e.id, "published")}>{busy === e.id && <Loader2 className="animate-spin" />}Pubblica</Button>}
                  {e.place.lat == null && <Button size="sm" variant="ghost" onClick={() => setColloca(colloca === e.id ? null : e.id)}><MapPin />Colloca sulla mappa</Button>}
                  {staff && e.participation === "posto" && <Button size="sm" variant="ghost" onClick={() => setAperto(aperto === e.id ? null : e.id)}><CalendarPlus />Genera posti</Button>}
                  <Button size="sm" variant="ghost" disabled={busy === e.id} onClick={() => { if (window.confirm(`Annullare «${e.title}»? Gli appuntamenti presi su questo evento vengono annullati e chi si era iscritto riceve una notifica.`)) void stato(e.id, "cancelled"); }}>Annulla evento</Button>
                </div>
              )}
              {aperto === e.id && <GeneraPosti evento={e} onDone={() => { setAperto(null); onChanged(); }} />}
              {colloca === e.id && (
                <div className="mt-4 max-w-xl">
                  <p className="mb-2 text-[12.5px] text-ink-3">Tocca la mappa nel punto in cui si svolge l&apos;evento.</p>
                  <EventiMappa items={[]} className="h-[220px]" onPick={(lat, lng) => {
                    void api(`/prevention-events/${e.id}`, { method: "PATCH", json: { lat, lng } }).then(() => { setColloca(null); onChanged(); }).catch((x) => setErr((x as Error).message));
                  }} />
                </div>
              )}
            </motion.li>
          );
        })}
      </ul>
    </>
  );
}

function GeneraPosti({ evento, onDone }: { evento: EventoCC; onDone: () => void }) {
  const giorno = (d: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(d));
  const [g, setG] = useState({ day: giorno(evento.startsAt), from: "09:00", to: "12:00", durationMin: 20 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const vai = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ created: number }>(`/prevention-events/${evento.id}/slots/generate`, { json: { days: [g.day], from: g.from, to: g.to, durationMin: Number(g.durationMin) } });
      setMsg(`${r.created} posti creati.`);
      setTimeout(onDone, 900);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 grid max-w-xl grid-cols-2 gap-3 rounded-sheet bg-sunken/60 p-4 sm:grid-cols-4">
      <label className="text-[12.5px] text-ink-2">Giorno<input type="date" value={g.day} min={giorno(evento.startsAt)} max={giorno(evento.endsAt)} onChange={(e) => setG({ ...g, day: e.target.value })} className={cn(campo, "bg-surface")} /></label>
      <label className="text-[12.5px] text-ink-2">Dalle<input type="time" value={g.from} onChange={(e) => setG({ ...g, from: e.target.value })} className={cn(campo, "bg-surface")} /></label>
      <label className="text-[12.5px] text-ink-2">Alle<input type="time" value={g.to} onChange={(e) => setG({ ...g, to: e.target.value })} className={cn(campo, "bg-surface")} /></label>
      <label className="text-[12.5px] text-ink-2">Minuti<input type="number" min={5} max={240} value={g.durationMin} onChange={(e) => setG({ ...g, durationMin: Number(e.target.value) })} className={cn(campo, "bg-surface")} /></label>
      <div className="col-span-full flex items-center gap-3">
        <Button size="sm" disabled={busy} onClick={() => void vai()}>{busy && <Loader2 className="animate-spin" />}Crea i posti</Button>
        {msg && <span className="text-[13px] text-ink-2">{msg}</span>}
      </div>
    </div>
  );
}
