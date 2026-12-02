"use client";
import { Loader2, X } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { D, S } from "@/components/aida/motion";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type Sede, TEMI, TIPI } from "./eventi";

const EventiMappa = dynamic(() => import("./EventiMappa"), { ssr: false, loading: () => <div className="h-[220px] rounded-sheet bg-sunken" /> });

export const campo = "mt-1.5 h-11 w-full rounded-control bg-sunken px-3.5 text-[15px] outline-none transition-shadow placeholder:text-ink-3/70 focus:ring-2 focus:ring-thread";

export function Scelta<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup">
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cn("h-10 rounded-control px-3.5 text-[14px] transition-colors", value === k ? "bg-accent font-medium text-accent-contrast" : "bg-sunken text-ink-2 hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

/** "2026-12-12T09:00" (ora locale del browser) → ISO; e ritorno per il valore iniziale. */
const iso = (local: string) => new Date(local).toISOString();
const ora = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);

/**
 * Nuovo evento di prevenzione (in bozza). L'ente sanitario può creare eventi con posti di esame su una sua sede;
 * le associazioni creano incontri, sportelli e accompagnamenti con luogo libero (posizione con un clic sulla mappa).
 */
export function EventoForm({ staff, sites, campaignId, onClose, onSaved }: { staff: boolean; sites: Sede[]; campaignId?: string | null; onClose: () => void; onSaved: (id: string, publish: boolean) => void }) {
  const [f, setF] = useState(() => {
    const domani = new Date(Date.now() + 86400e3);
    domani.setHours(9, 0, 0, 0);
    return {
    title: "", description: "", audience: "", topic: "generale", kind: "incontro", participation: "iscrizione" as "posto" | "iscrizione" | "libero",
    startsAt: ora(domani), endsAt: ora(new Date(domani.getTime() + 2 * 3600e3)), siteId: "", placeName: "", address: "", lat: null as number | null, lng: null as number | null,
    capacity: "", campaignId: campaignId ?? "",
    };
  });
  const { data: campagne } = useApi<{ items: { id: string; name: string; status: string }[] }>(staff ? "/campaigns" : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const primo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    primo.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const sede = sites.find((s) => s.id === f.siteId);
  const posizione = sede?.lat != null && sede.lng != null ? { lat: sede.lat, lng: sede.lng } : f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null;
  const ok = f.title.trim().length >= 3 && f.endsAt >= f.startsAt && (f.siteId || f.placeName.trim()) && (f.participation !== "posto" || (f.siteId && ["mammografia", "cervicale"].includes(f.topic)));

  const salva = async (publish: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const { id } = await api<{ id: string }>("/prevention-events", {
        json: {
          title: f.title.trim(), description: f.description.trim(), audience: f.audience.trim() || null, topic: f.topic, kind: f.kind, participation: f.participation,
          startsAt: iso(f.startsAt), endsAt: iso(f.endsAt), siteId: f.siteId || null, placeName: f.placeName.trim() || null, address: f.address.trim() || null,
          lat: sede ? null : f.lat, lng: sede ? null : f.lng, capacity: f.participation === "iscrizione" && f.capacity ? Number(f.capacity) : null, campaignId: f.campaignId || null,
        },
      });
      if (publish) await api(`/prevention-events/${id}`, { method: "PATCH", json: { status: "published" } });
      onSaved(id, publish);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const iter: ["posto" | "iscrizione" | "libero", string][] = staff
    ? [["posto", "Prenota un orario"], ["iscrizione", "Iscrizione"], ["libero", "Accesso libero"]]
    : [["iscrizione", "Iscrizione"], ["libero", "Accesso libero"]];

  return (
    <>
      <motion.div className="fixed inset-0 z-[1000] bg-night/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} onClick={onClose} />
      <motion.form
        role="dialog" aria-modal="true" aria-label="Nuovo evento"
        className="fixed inset-y-3 right-3 z-[1001] flex w-[min(560px,calc(100vw-24px))] flex-col rounded-sheet bg-surface shadow-[var(--shadow-sopra)]"
        initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida}
        onSubmit={(e) => { e.preventDefault(); if (ok) void salva(Boolean(posizione) && f.participation !== "posto"); }}
      >
        <header className="flex items-center justify-between px-8 pt-7">
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">Nuovo evento</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-sunken hover:text-ink"><X className="size-[18px]" /></button>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto px-8 pb-4 pt-6">
          <label className="block text-[13.5px] text-ink-2">Titolo<input ref={primo} required minLength={3} maxLength={140} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={campo} placeholder="Open day mammografia" /></label>
          <div className="text-[13.5px] text-ink-2">Tema<Scelta value={f.topic} onChange={(v) => setF({ ...f, topic: v })} options={TEMI} /></div>
          <div className="text-[13.5px] text-ink-2">Tipo<Scelta value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={TIPI} /></div>
          <div className="text-[13.5px] text-ink-2">
            Come si partecipa<Scelta value={f.participation} onChange={(v) => setF({ ...f, participation: v, kind: v === "posto" ? "esame" : f.kind })} options={iter} />
            {f.participation === "posto" && <p className="mt-2 text-[12.5px] text-ink-3">Solo per mammografia e screening cervicale, su una sede dell&apos;ente. I posti si generano dopo, dall&apos;elenco eventi.</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block text-[13.5px] text-ink-2">Inizio<input type="datetime-local" required value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} className={campo} /></label>
            <label className="block text-[13.5px] text-ink-2">Fine<input type="datetime-local" required min={f.startsAt} value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} className={campo} /></label>
          </div>
          {staff && sites.length > 0 && (
            <label className="block text-[13.5px] text-ink-2">Sede dell&apos;ente {f.participation !== "posto" && <span className="text-ink-3">(oppure un luogo qui sotto)</span>}
              <select value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })} className={campo}>
                <option value="">—</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {!f.siteId && (
            <>
              <label className="block text-[13.5px] text-ink-2">Luogo<input value={f.placeName} maxLength={200} onChange={(e) => setF({ ...f, placeName: e.target.value })} className={campo} placeholder="Biblioteca di quartiere" /></label>
              <label className="block text-[13.5px] text-ink-2">Indirizzo <span className="text-ink-3">(facoltativo)</span><input value={f.address} maxLength={300} onChange={(e) => setF({ ...f, address: e.target.value })} className={campo} /></label>
              <div className="text-[13.5px] text-ink-2">
                Posizione sulla mappa <span className="text-ink-3">{f.lat != null ? `· ${f.lat}, ${f.lng}` : "· tocca la mappa per collocarlo"}</span>
                <div className="mt-1.5"><EventiMappa items={[]} pick={f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null} onPick={(lat, lng) => setF({ ...f, lat, lng })} className="h-[220px]" /></div>
              </div>
            </>
          )}
          {f.participation === "iscrizione" && (
            <label className="block text-[13.5px] text-ink-2">Posti disponibili <span className="text-ink-3">(vuoto: senza limite)</span><input type="number" min={1} max={10000} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} className={campo} /></label>
          )}
          <label className="block text-[13.5px] text-ink-2">A chi è rivolto <span className="text-ink-3">(facoltativo)</span><input value={f.audience} maxLength={300} onChange={(e) => setF({ ...f, audience: e.target.value })} className={campo} placeholder="Donne tra 50 e 69 anni" /></label>
          <label className="block text-[13.5px] text-ink-2">Descrizione<textarea value={f.description} maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} className={cn(campo, "h-auto resize-none py-3")} /></label>
          {staff && campagne && campagne.items.length > 0 && (
            <label className="block text-[13.5px] text-ink-2">Campagna che lo promuove <span className="text-ink-3">(facoltativa)</span>
              <select value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })} className={campo}>
                <option value="">Nessuna</option>
                {campagne.items.filter((c) => c.status !== "closed").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <footer className="flex items-center gap-3 border-t border-line px-8 py-5">
          <span className="flex-1 text-[12.5px] text-ink-3">{err ? <span className="text-crit">{err}</span> : f.participation === "posto" ? "Parte in bozza: genera i posti, poi pubblica." : !posizione ? "Senza posizione resta in bozza." : null}</span>
          <Button type="button" variant="ghost" size="lg" disabled={!ok || busy} onClick={() => void salva(false)}>Salva in bozza</Button>
          {f.participation !== "posto" && <Button type="submit" size="lg" disabled={!ok || busy || !posizione}>{busy && <Loader2 className="animate-spin" />}Pubblica</Button>}
        </footer>
      </motion.form>
    </>
  );
}
