"use client";
import { AlertCircle, Loader2, MapPin, Search, X } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { D, S } from "@/components/aida/motion";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type EventoCC, type Sede, TEMI, TIPI } from "./eventi";

const EventiMappa = dynamic(() => import("./EventiMappa"), { ssr: false, loading: () => <div className="h-[240px] rounded-sheet bg-sunken" /> });

export const campo = "mt-1.5 h-11 w-full rounded-control bg-sunken px-3.5 text-[15px] outline-none transition-shadow placeholder:text-ink-3/70 focus:ring-2 focus:ring-thread";

export function Scelta<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label?: string }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cn("h-9 rounded-control px-3 text-[13.5px] transition-colors", value === k ? "bg-accent font-medium text-accent-contrast" : "bg-sunken text-ink-2 hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

// ───────────── Orari: sempre in ora di Roma, qualunque sia il fuso del browser ─────────────
const ROMA = "Europe/Rome";
function romaParti(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: ROMA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute };
}
/** "2026-12-12T09:00" inteso a Roma → ISO. */
function romaIso(locale: string) {
  const [data, ora] = locale.split("T");
  const [y, m, d] = data.split("-").map(Number);
  const [hh, mm] = ora.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = romaParti(new Date(guess));
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - guess;
  return new Date(guess - offset).toISOString();
}
/** ISO → "2026-12-12T09:00" a Roma (valore per <input type="datetime-local">). */
function romaLocale(iso: string | Date) {
  const p = romaParti(new Date(iso));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${z(p.m)}-${z(p.d)}T${z(p.hh)}:${z(p.mm)}`;
}

type Dove = "sede" | "luogo" | "online";
type Iter = "posto" | "iscrizione" | "libero";

function iniziale(e: EventoCC | undefined, campaignId: string | null | undefined) {
  if (e) {
    return {
      title: e.title, description: e.description, audience: e.audience ?? "", topic: e.topic, kind: e.kind, participation: e.participation as Iter,
      startsAt: romaLocale(e.startsAt), endsAt: romaLocale(e.endsAt),
      dove: (e.place.siteId ? "sede" : e.place.onlineUrl ? "online" : "luogo") as Dove,
      siteId: e.place.siteId ?? "", placeName: e.place.siteId || e.place.onlineUrl ? "" : e.place.name, address: e.place.address ?? "",
      lat: e.place.siteId ? null : e.place.lat, lng: e.place.siteId ? null : e.place.lng, onlineUrl: e.place.onlineUrl ?? "",
      capacity: e.availability.capacity != null ? String(e.availability.capacity) : "", campaignId: e.campaignId ?? "",
    };
  }
  const domani = new Date(Date.now() + 86400e3);
  const g = romaLocale(domani).slice(0, 10);
  return {
    title: "", description: "", audience: "", topic: "generale", kind: "incontro", participation: "iscrizione" as Iter,
    startsAt: `${g}T09:00`, endsAt: `${g}T11:00`, dove: "luogo" as Dove, siteId: "", placeName: "", address: "",
    lat: null as number | null, lng: null as number | null, onlineUrl: "", capacity: "", campaignId: campaignId ?? "",
  };
}

/**
 * Crea o modifica un evento di prevenzione. Qualunque ente o associazione: incontri, laboratori, sportelli,
 * attività fisica, eventi online; l'ente con sedi proprie anche eventi con orari da prenotare, per qualunque tema.
 * Dice sempre cosa manca per salvare o pubblicare, e conferma ciò che è stato fatto.
 */
export function EventoForm({ staff, sites, campaignId, evento, onClose, onSaved }: {
  staff: boolean;
  sites: Sede[];
  campaignId?: string | null;
  evento?: EventoCC;
  onClose: () => void;
  onSaved: (id: string, messaggio: string) => void;
}) {
  const modifica = Boolean(evento);
  const [f, setF] = useState(() => iniziale(evento, campaignId));
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const [fitKey, setFitKey] = useState("iniziale");
  const { data: campagne } = useApi<{ items: { id: string; name: string; status: string }[] }>(staff ? "/campaigns" : null);
  const [busy, setBusy] = useState<"bozza" | "pubblica" | "salva" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cerca, setCerca] = useState<{ stato: "idle" | "busy" | "ok" | "nessuno" | "errore"; testo?: string }>({ stato: "idle" });
  const primo = useRef<HTMLInputElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  // Il cursore va sul titolo una sola volta, all'apertura: se dipendesse da onClose (ricreata a ogni
  // aggiornamento della pagina) tornerebbe sul titolo e il pannello risalirebbe in cima a ogni ricarica dei dati.
  const chiudi = useRef(onClose);
  useEffect(() => {
    chiudi.current = onClose;
  });
  useEffect(() => {
    primo.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => e.key === "Escape" && chiudi.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const sede = f.dove === "sede" ? sites.find((s) => s.id === f.siteId) : undefined;
  const posizione = sede?.lat != null && sede.lng != null ? { lat: sede.lat, lng: sede.lng } : f.dove === "luogo" && f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null;
  const urlOk = /^https?:\/\/\S+\.\S+/.test(f.onlineUrl.trim());

  // Cosa manca: per salvare (anche in bozza) e, in più, per pubblicare.
  const perSalvare: string[] = [];
  if (f.title.trim().length < 3) perSalvare.push("un titolo (almeno 3 caratteri)");
  if (!f.startsAt || !f.endsAt || f.endsAt < f.startsAt) perSalvare.push("una fine successiva all'inizio");
  if (f.dove === "sede" && !f.siteId) perSalvare.push("la sede");
  if (f.dove === "luogo" && !f.placeName.trim()) perSalvare.push("il nome del luogo");
  if (f.dove === "online" && !urlOk) perSalvare.push("un collegamento valido (https://…)");
  if (f.participation === "posto" && f.dove !== "sede") perSalvare.push("una sede dell'ente (gli orari da prenotare sono su una sede)");
  if (f.participation === "iscrizione" && f.capacity && (!Number.isInteger(Number(f.capacity)) || Number(f.capacity) < 1)) perSalvare.push("un numero di posti valido");
  const perPubblicare = [...perSalvare];
  if (f.dove !== "online" && !posizione) perPubblicare.push(f.dove === "luogo" ? "la posizione sulla mappa (cerca l'indirizzo o tocca la mappa)" : "la posizione della sede");
  const posto = f.participation === "posto";

  const dati = () => ({
    title: f.title.trim(), description: f.description.trim(), audience: f.audience.trim() || null, topic: f.topic, kind: f.kind, participation: f.participation,
    startsAt: romaIso(f.startsAt), endsAt: romaIso(f.endsAt),
    siteId: f.dove === "sede" ? f.siteId : null,
    placeName: f.dove === "luogo" ? f.placeName.trim() : null,
    address: f.dove === "luogo" ? f.address.trim() || null : null,
    lat: f.dove === "luogo" ? f.lat : null, lng: f.dove === "luogo" ? f.lng : null,
    onlineUrl: f.dove === "online" ? f.onlineUrl.trim() : null,
    capacity: f.participation === "iscrizione" && f.capacity ? Number(f.capacity) : null,
    campaignId: f.campaignId || null,
  });

  const salva = async (azione: "bozza" | "pubblica" | "salva") => {
    setBusy(azione);
    setErr(null);
    try {
      let id = evento?.id;
      if (id) await api(`/prevention-events/${id}`, { method: "PATCH", json: dati() });
      else id = (await api<{ id: string }>("/prevention-events", { json: dati() })).id;
      if (azione === "pubblica") await api(`/prevention-events/${id}`, { method: "PATCH", json: { status: "published" } });
      onSaved(id!, azione === "pubblica" ? "Evento pubblicato: ora è visibile nell'app." : azione === "salva" ? "Modifiche salvate." : posto ? "Bozza salvata. Ora crea gli orari da «Genera posti», poi pubblica." : "Bozza salvata: la trovi in «I miei».");
    } catch (e) {
      setErr((e as Error).message || "Non sono riuscito a salvare. Riprova.");
      corpo.current?.scrollTo({ top: 0, behavior: "smooth" });
      setBusy(null);
    }
  };

  const trovaIndirizzo = async () => {
    // Dalla ricerca più precisa alla più larga: indirizzo, nome + indirizzo, solo nome.
    const tentativi = [f.address.trim(), [f.placeName, f.address].filter((x) => x.trim()).join(", "), f.placeName.trim()].filter((q, i, a) => q && a.indexOf(q) === i);
    if (!tentativi.length) return;
    setCerca({ stato: "busy" });
    try {
      let res: { lat: string; lon: string; display_name: string }[] = [];
      for (const q of tentativi) {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&accept-language=it&q=${encodeURIComponent(q)}`);
        res = (await r.json()) as typeof res;
        if (res.length) break;
      }
      if (!res.length) return setCerca({ stato: "nessuno" });
      set({ lat: Number(Number(res[0].lat).toFixed(5)), lng: Number(Number(res[0].lon).toFixed(5)) });
      setFitKey(`cerca:${res[0].lat},${res[0].lon}`);
      setCerca({ stato: "ok", testo: res[0].display_name });
    } catch {
      setCerca({ stato: "errore" });
    }
  };

  const iter: [Iter, string][] = staff && sites.length
    ? [["iscrizione", "Iscrizione"], ["libero", "Accesso libero"], ["posto", "Orari da prenotare"]]
    : [["iscrizione", "Iscrizione"], ["libero", "Accesso libero"]];
  const dove: [Dove, string][] = [...(staff && sites.length ? [["sede", "Sede dell'ente"] as [Dove, string]] : []), ["luogo", "Un luogo"], ["online", "Online"]];
  const titoloSezione = "font-display text-[15px] font-semibold tracking-[-0.01em] text-ink";

  return (
    <>
      <motion.div className="fixed inset-0 z-[1000] bg-night/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} onClick={onClose} />
      <motion.form
        role="dialog" aria-modal="true" aria-label={modifica ? "Modifica evento" : "Nuovo evento"}
        className="fixed inset-y-3 right-3 z-[1001] flex w-[min(600px,calc(100vw-24px))] flex-col rounded-sheet bg-surface shadow-[var(--shadow-sopra)]"
        initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida}
        onSubmit={(e) => { e.preventDefault(); }}
      >
        <header className="flex items-center justify-between px-8 pt-7">
          <div>
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">{modifica ? "Modifica evento" : "Nuovo evento"}</h2>
            {modifica && <p className="mt-0.5 text-[12.5px] text-ink-3">{evento!.status === "published" ? "Pubblicato: le modifiche si vedono subito nell'app." : "Bozza: non ancora visibile nell'app."}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-sunken hover:text-ink"><X className="size-[18px]" /></button>
        </header>

        <div ref={corpo} className="flex-1 space-y-8 overflow-y-auto px-8 pb-6 pt-5">
          {err && (
            <div role="alert" className="flex gap-2.5 rounded-control bg-crit-soft px-4 py-3 text-[13.5px] text-crit">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />{err}
            </div>
          )}

          <section className="space-y-4">
            <h3 className={titoloSezione}>Cosa</h3>
            <label className="block text-[13.5px] text-ink-2">Titolo<input ref={primo} maxLength={140} value={f.title} onChange={(e) => set({ title: e.target.value })} className={campo} placeholder="Es. Open day vaccinazioni, Camminata della salute" /></label>
            <div className="text-[13.5px] text-ink-2">Tema<Scelta label="Tema" value={f.topic} onChange={(v) => set({ topic: v })} options={TEMI} /></div>
            <div className="text-[13.5px] text-ink-2">Tipo<Scelta label="Tipo" value={f.kind} onChange={(v) => set({ kind: v, ...(v === "online" ? { dove: "online" as Dove } : {}) })} options={TIPI} /></div>
          </section>

          <section className="space-y-4">
            <h3 className={titoloSezione}>Quando <span className="text-[12.5px] font-normal text-ink-3">· ora italiana</span></h3>
            <div className="grid grid-cols-2 gap-4">
              <label className="block text-[13.5px] text-ink-2">Inizio<input type="datetime-local" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value, ...(f.endsAt < e.target.value ? { endsAt: e.target.value } : {}) })} className={campo} /></label>
              <label className="block text-[13.5px] text-ink-2">Fine<input type="datetime-local" min={f.startsAt} value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} className={campo} /></label>
            </div>
            <p className="text-[12.5px] text-ink-3">Per un periodo lungo (es. un punto vaccinale aperto per settimane) metti la fine all&apos;ultimo giorno.</p>
          </section>

          <section className="space-y-4">
            <h3 className={titoloSezione}>Dove</h3>
            <Scelta label="Dove" value={f.dove} onChange={(v) => { set({ dove: v }); setFitKey(`dove:${v}`); }} options={dove} />
            {f.dove === "sede" && (
              <label className="block text-[13.5px] text-ink-2">Sede
                <select value={f.siteId} onChange={(e) => { set({ siteId: e.target.value }); setFitKey(`sede:${e.target.value}`); }} className={campo}>
                  <option value="">Scegli una sede</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            {f.dove === "luogo" && (
              <>
                <label className="block text-[13.5px] text-ink-2">Nome del luogo<input value={f.placeName} maxLength={200} onChange={(e) => set({ placeName: e.target.value })} className={campo} placeholder="Es. Biblioteca di quartiere, Parco della Caffarella" /></label>
                <label className="block text-[13.5px] text-ink-2">Indirizzo <span className="text-ink-3">(facoltativo, aiuta a trovarlo)</span>
                  <div className="mt-1.5 flex gap-2">
                    <input value={f.address} maxLength={300} onChange={(e) => set({ address: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void trovaIndirizzo(); } }} className={cn(campo, "mt-0 flex-1")} placeholder="Via, numero, città" />
                    <Button type="button" variant="secondary" className="h-11" disabled={cerca.stato === "busy" || !(f.placeName.trim() || f.address.trim())} onClick={() => void trovaIndirizzo()}>
                      {cerca.stato === "busy" ? <Loader2 className="animate-spin" /> : <Search />}Trova
                    </Button>
                  </div>
                </label>
              </>
            )}
            {f.dove === "online" && (
              <label className="block text-[13.5px] text-ink-2">Collegamento<input type="url" value={f.onlineUrl} maxLength={500} onChange={(e) => set({ onlineUrl: e.target.value })} className={campo} placeholder="https://…" />
                <span className="mt-1.5 block text-[12.5px] text-ink-3">Gli eventi online non compaiono sulla mappa ma nell&apos;elenco dell&apos;app, con il pulsante per partecipare.</span>
              </label>
            )}
            {f.dove !== "online" && (f.dove === "luogo" || sede) && (
              <div className="text-[13.5px] text-ink-2">
                <p className="mb-1.5 flex items-center gap-1.5">
                  <MapPin className="size-3.5" />
                  {posizione ? <span className="text-ink">Posizione impostata{f.dove === "luogo" && " · tocca la mappa per spostarla"}</span> : <span>Tocca la mappa nel punto dell&apos;evento, oppure usa «Trova»</span>}
                </p>
                {cerca.stato === "ok" && <p className="mb-1.5 text-[12.5px] text-ink-3">Trovato: {cerca.testo}</p>}
                {cerca.stato === "nessuno" && <p className="mb-1.5 text-[12.5px] text-crit">Indirizzo non trovato: prova a scriverlo diversamente o tocca la mappa.</p>}
                {cerca.stato === "errore" && <p className="mb-1.5 text-[12.5px] text-crit">Ricerca non disponibile ora: tocca la mappa per collocare l&apos;evento.</p>}
                <EventiMappa items={[]} pick={posizione} fitKey={fitKey} onPick={f.dove === "luogo" ? (lat, lng) => set({ lat, lng }) : undefined} className="h-[240px]" />
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h3 className={titoloSezione}>Come si partecipa</h3>
            <Scelta label="Come si partecipa" value={f.participation} onChange={(v) => set({ participation: v, ...(v === "posto" && sites.length ? { dove: "sede" as Dove } : {}) })} options={modifica && evento!.participation === "posto" ? [["posto", "Orari da prenotare"]] : iter} />
            {f.participation === "iscrizione" && (
              <label className="block text-[13.5px] text-ink-2">Posti disponibili <span className="text-ink-3">(vuoto: senza limite)</span><input type="number" min={1} max={10000} value={f.capacity} onChange={(e) => set({ capacity: e.target.value })} className={cn(campo, "max-w-[180px]")} /></label>
            )}
            {f.participation === "posto" && <p className="text-[12.5px] text-ink-3">Le persone scelgono giorno e orario tra quelli che crei con «Genera posti» dopo il salvataggio. Chi ha già un appuntamento per lo stesso tema lo sposta, non ne prende due.</p>}
            {f.participation === "libero" && <p className="text-[12.5px] text-ink-3">Ci si presenta e basta: nell&apos;app c&apos;è solo «Aggiungi al calendario».</p>}
          </section>

          <section className="space-y-4">
            <h3 className={titoloSezione}>Dettagli</h3>
            <label className="block text-[13.5px] text-ink-2">A chi è rivolto <span className="text-ink-3">(facoltativo)</span><input value={f.audience} maxLength={300} onChange={(e) => set({ audience: e.target.value })} className={campo} placeholder="Es. Adulti dai 65 anni, famiglie, tutti" /></label>
            <label className="block text-[13.5px] text-ink-2">Descrizione<textarea value={f.description} maxLength={2000} onChange={(e) => set({ description: e.target.value })} rows={4} className={cn(campo, "h-auto resize-y py-3")} placeholder="Cosa succede, cosa portare, come arrivare." /></label>
            {staff && campagne && campagne.items.length > 0 && (
              <label className="block text-[13.5px] text-ink-2">Campagna che lo promuove <span className="text-ink-3">(facoltativa)</span>
                <select value={f.campaignId} onChange={(e) => set({ campaignId: e.target.value })} className={campo}>
                  <option value="">Nessuna</option>
                  {campagne.items.filter((c) => c.status !== "closed").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
          </section>
        </div>

        <footer className="border-t border-line px-8 py-4">
          <p className="mb-3 min-h-[18px] text-[12.5px]" aria-live="polite">
            {perSalvare.length ? (
              <span className="text-ink-2">Per salvare manca: {perSalvare.join(", ")}.</span>
            ) : !modifica || evento!.status === "draft" ? (
              posto ? <span className="text-ink-3">Si salva in bozza: dopo crei gli orari e pubblichi dall&apos;elenco.</span>
              : perPubblicare.length ? <span className="text-ink-2">Puoi salvare in bozza. Per pubblicare manca: {perPubblicare.slice(perSalvare.length).join(", ")}.</span>
              : <span className="text-ink-3">Pronto: salva in bozza o pubblica subito.</span>
            ) : perPubblicare.length ? <span className="text-ink-2">Un evento pubblicato ha bisogno di: {perPubblicare.join(", ")}.</span> : <span className="text-ink-3">Le modifiche saranno visibili subito.</span>}
          </p>
          <div className="flex items-center justify-end gap-3">
            <Button type="button" variant="ghost" size="lg" onClick={onClose} disabled={busy != null}>Annulla</Button>
            {modifica && evento!.status === "published" ? (
              <Button type="button" size="lg" disabled={busy != null || perPubblicare.length > 0} onClick={() => void salva("salva")}>{busy === "salva" && <Loader2 className="animate-spin" />}Salva modifiche</Button>
            ) : (
              <>
                <Button type="button" variant={posto ? "primary" : "secondary"} size="lg" disabled={busy != null || perSalvare.length > 0} onClick={() => void salva(modifica ? "salva" : "bozza")}>
                  {(busy === "bozza" || busy === "salva") && <Loader2 className="animate-spin" />}{modifica ? "Salva bozza" : "Salva in bozza"}
                </Button>
                {!posto && (
                  <Button type="button" size="lg" disabled={busy != null || perPubblicare.length > 0} onClick={() => void salva("pubblica")}>{busy === "pubblica" && <Loader2 className="animate-spin" />}Pubblica</Button>
                )}
              </>
            )}
          </div>
        </footer>
      </motion.form>
    </>
  );
}
