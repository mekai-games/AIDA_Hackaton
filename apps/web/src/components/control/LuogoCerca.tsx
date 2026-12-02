"use client";
import { Loader2, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Un solo campo per il luogo dell'evento, come in un'app di mappe: mentre si scrive propone posti e indirizzi
 * (Photon, motore di ricerca di OpenStreetMap pensato per la ricerca durante la digitazione), con preferenza
 * per la zona dell'ente. Scegliendo un suggerimento si fissano nome, indirizzo e punto sulla mappa.
 */
export interface Luogo { name: string; address: string | null; lat: number; lng: number }

interface Suggerimento extends Luogo { id: string; dettaglio: string }

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { osm_id?: number; name?: string; street?: string; housenumber?: string; postcode?: string; district?: string; city?: string; county?: string; state?: string; locality?: string };
}

/** Riquadro dell'Italia: niente risultati all'estero. */
const ITALIA = "6.6,35.4,18.6,47.1";

function suggerimento(f: PhotonFeature): Suggerimento | null {
  const p = f.properties;
  const via = [p.street, p.housenumber].filter(Boolean).join(" ");
  const titolo = p.name || via;
  if (!titolo) return null;
  const luogo = p.city || p.locality || p.county;
  const parti = [p.name && via ? via : null, p.district && p.district !== luogo ? p.district : null, luogo, p.state].filter((x, i, a): x is string => Boolean(x) && a.indexOf(x) === i);
  const dettaglio = parti.join(", ");
  const [lng, lat] = f.geometry.coordinates;
  return { id: `${p.osm_id ?? ""}-${lat}-${lng}`, name: titolo, address: [titolo !== via ? via : null, luogo].filter(Boolean).join(", ") || dettaglio || null, dettaglio, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

export function LuogoCerca({ nome, scelto, vicino, onTesto, onScelta, className }: {
  /** Testo attuale del campo (il nome del luogo). */
  nome: string;
  /** C'è già un punto scelto per questo nome. */
  scelto: boolean;
  /** Centro verso cui orientare i risultati (sedi dell'ente, altrimenti Roma). */
  vicino: { lat: number; lng: number };
  onTesto: (testo: string) => void;
  onScelta: (l: Luogo) => void;
  className?: string;
}) {
  const [risultati, setRisultati] = useState<Suggerimento[]>([]);
  const [aperto, setAperto] = useState(false);
  const [attivo, setAttivo] = useState(-1);
  const [stato, setStato] = useState<"idle" | "busy" | "vuoto" | "errore">("idle");
  const [cercare, setCercare] = useState(false);
  const lista = useId();
  const box = useRef<HTMLDivElement>(null);

  // Ricerca mentre si scrive: attesa breve, la richiesta precedente si annulla.
  useEffect(() => {
    const q = nome.trim();
    if (!cercare || q.length < 3) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setStato("busy");
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=default&lat=${vicino.lat}&lon=${vicino.lng}&bbox=${ITALIA}`;
        const r = await fetch(url, { signal: ctrl.signal });
        const d = (await r.json()) as { features?: PhotonFeature[] };
        const visti = new Set<string>();
        const out = (d.features ?? []).map(suggerimento).filter((s): s is Suggerimento => {
          if (!s) return false;
          const k = `${s.name}|${s.dettaglio}`;
          if (visti.has(k)) return false;
          visti.add(k);
          return true;
        });
        setRisultati(out);
        setAttivo(out.length ? 0 : -1);
        setAperto(true);
        setStato(out.length ? "idle" : "vuoto");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setStato("errore");
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [nome, cercare, vicino.lat, vicino.lng]);

  // Clic fuori: chiude i suggerimenti.
  useEffect(() => {
    const fuori = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setAperto(false); };
    document.addEventListener("mousedown", fuori);
    return () => document.removeEventListener("mousedown", fuori);
  }, []);

  const scegli = (s: Suggerimento) => {
    setCercare(false);
    setAperto(false);
    setRisultati([]);
    setStato("idle");
    onScelta({ name: s.name, address: s.address, lat: s.lat, lng: s.lng });
  };

  const mostra = aperto && nome.trim().length >= 3 && (risultati.length > 0 || stato === "vuoto");

  return (
    <div ref={box} className={cn("relative", className)}>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <input
          role="combobox"
          aria-expanded={mostra}
          aria-controls={lista}
          aria-autocomplete="list"
          aria-activedescendant={mostra && attivo >= 0 ? `${lista}-${attivo}` : undefined}
          autoComplete="off"
          value={nome}
          maxLength={200}
          onChange={(e) => { setCercare(true); onTesto(e.target.value); }}
          onFocus={() => { if (risultati.length) setAperto(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && risultati.length) { e.preventDefault(); setAperto(true); setAttivo((i) => (i + 1) % risultati.length); }
            else if (e.key === "ArrowUp" && risultati.length) { e.preventDefault(); setAttivo((i) => (i <= 0 ? risultati.length - 1 : i - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); if (mostra && attivo >= 0 && risultati[attivo]) scegli(risultati[attivo]); }
            else if (e.key === "Escape" && mostra) { e.preventDefault(); setAperto(false); }
          }}
          className="mt-1.5 h-11 w-full rounded-control bg-sunken pl-10 pr-10 text-[15px] outline-none transition-shadow placeholder:text-ink-3/70 focus:ring-2 focus:ring-thread"
          placeholder="Cerca un posto o un indirizzo"
        />
        {stato === "busy" && <Loader2 className="absolute right-3.5 top-[calc(50%+3px)] size-4 -translate-y-1/2 animate-spin text-ink-3" />}
      </div>
      {mostra && (
        <ul id={lista} role="listbox" className="absolute inset-x-0 top-full z-[1200] mt-1 max-h-72 overflow-y-auto rounded-control border border-line bg-surface py-1 shadow-[var(--shadow-sopra)]">
          {risultati.map((s, i) => (
            <li
              key={s.id}
              id={`${lista}-${i}`}
              role="option"
              aria-selected={i === attivo}
              onMouseDown={(e) => { e.preventDefault(); scegli(s); }}
              onMouseEnter={() => setAttivo(i)}
              className={cn("flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5", i === attivo && "bg-sunken")}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-3" />
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-ink">{s.name}</span>
                {s.dettaglio && <span className="block truncate text-[12.5px] text-ink-3">{s.dettaglio}</span>}
              </span>
            </li>
          ))}
          {stato === "vuoto" && <li className="px-3.5 py-2.5 text-[13px] text-ink-3">Nessun posto trovato. Prova con un altro nome, oppure tocca la mappa.</li>}
        </ul>
      )}
      {stato === "errore" && <p className="mt-1.5 text-[12.5px] text-crit">Suggerimenti non disponibili ora: scrivi il nome e tocca la mappa per collocare l&apos;evento.</p>}
      {!scelto && !mostra && nome.trim().length >= 3 && stato === "idle" && <p className="mt-1.5 text-[12.5px] text-ink-3">Scegli un suggerimento, oppure tocca la mappa nel punto dell&apos;evento.</p>}
    </div>
  );
}
