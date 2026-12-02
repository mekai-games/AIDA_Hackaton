"use client";
import { CalendarPlus, Loader2, Pencil } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { passo } from "@/components/aida/motion";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type EventoCC, STATO_EVENTO } from "./eventi";
import { campo } from "./EventoForm";

/**
 * Elenco eventi del Control Center: gli eventi altrui in sola lettura, i propri con modifica, pubblica, annulla e genera posti.
 * Ogni azione dice com'è andata (onMessage) e gli errori restano accanto all'evento a cui si riferiscono.
 */
export function EventiElenco({ items, ownOrg, staff, onChanged, onEdit, onMessage, evidenza, vuoto }: {
  items: EventoCC[];
  ownOrg: string | null;
  staff: boolean;
  onChanged: () => void;
  onEdit?: (e: EventoCC) => void;
  onMessage?: (m: string) => void;
  evidenza?: string[] | null;
  vuoto?: string;
}) {
  const [aperto, setAperto] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; testo: string } | null>(null);
  const stato = async (e: EventoCC, status: "published" | "cancelled") => {
    setBusy(e.id);
    setErr(null);
    try {
      await api(`/prevention-events/${e.id}`, { method: "PATCH", json: { status } });
      onMessage?.(status === "published" ? `«${e.title}» è pubblicato: ora è visibile nell'app.` : `«${e.title}» è annullato.`);
      onChanged();
    } catch (x) {
      setErr({ id: e.id, testo: (x as Error).message });
    } finally {
      setBusy(null);
    }
  };
  if (!items.length) return <p className="py-10 text-center text-[15px] text-ink-3">{vuoto ?? "Nessun evento con questi filtri."}</p>;
  return (
    <ul>
      {items.map((e, i) => {
        const mio = ownOrg != null && e.organizer.id === ownOrg;
        const st = STATO_EVENTO[e.status];
        const senzaPosto = e.place.lat == null && !e.place.onlineUrl;
        const luogo = e.place.onlineUrl ? "Online" : e.place.name;
        return (
          <motion.li key={e.id} {...passo(i)} className={cn("border-b border-line py-5 transition-colors", evidenza?.includes(e.id) && "-mx-3 rounded-control bg-calm px-3")}>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] text-ink-3">{e.topicLabel} · {e.kindLabel} · {e.organizer.name}</p>
                <h3 className="mt-0.5 text-[16px] font-semibold leading-snug">{e.title}</h3>
                <p className="mt-1 text-[13px] text-ink-2 first-letter:uppercase">{e.dateLabel} · {luogo}{senzaPosto && e.status === "draft" && <span className="text-crit"> · manca la posizione</span>}</p>
              </div>
              <div className="text-right">
                <p className="flex items-center justify-end gap-2 text-[13px] text-ink-2"><span className={cn("size-2 rounded-full", st.punto)} />{st.parola}</p>
                {e.status !== "cancelled" && <p className="mt-1 text-[13.5px] tabular text-ink">{e.availability.label}</p>}
              </div>
            </div>
            {mio && e.status !== "cancelled" && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {onEdit && <Button size="sm" variant="secondary" onClick={() => onEdit(e)}><Pencil />Modifica</Button>}
                {e.status === "draft" && (
                  <Button size="sm" disabled={busy === e.id || senzaPosto} title={senzaPosto ? "Aggiungi la posizione con «Modifica»" : undefined} onClick={() => void stato(e, "published")}>
                    {busy === e.id && <Loader2 className="animate-spin" />}Pubblica
                  </Button>
                )}
                {staff && e.participation === "posto" && <Button size="sm" variant="ghost" onClick={() => setAperto(aperto === e.id ? null : e.id)}><CalendarPlus />Genera posti</Button>}
                <Button size="sm" variant="ghost" disabled={busy === e.id} onClick={() => { if (window.confirm(`Annullare «${e.title}»? Sparisce dall'app, gli appuntamenti presi vengono annullati e chi si era iscritto riceve una notifica.`)) void stato(e, "cancelled"); }}>Annulla evento</Button>
                {senzaPosto && e.status === "draft" && <span className="text-[12.5px] text-ink-3">Per pubblicare aggiungi la posizione con «Modifica».</span>}
              </div>
            )}
            {err?.id === e.id && <p role="alert" className="mt-2 text-[13px] text-crit">{err.testo}</p>}
            {aperto === e.id && <GeneraPosti evento={e} onDone={(n) => { setAperto(null); onMessage?.(`${n} posti creati per «${e.title}».`); onChanged(); }} />}
          </motion.li>
        );
      })}
    </ul>
  );
}

function GeneraPosti({ evento, onDone }: { evento: EventoCC; onDone: (creati: number) => void }) {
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
      setTimeout(() => onDone(r.created), 600);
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
