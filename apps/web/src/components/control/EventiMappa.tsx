"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { type EventoCC, perLuogo } from "./eventi";

/**
 * Mappa degli eventi (Leaflet, tessere OpenStreetMap). Un segnaposto per luogo con il numero di eventi.
 * Con `onPick` diventa un selettore di posizione: un clic sposta il punto senza ricentrare la mappa;
 * la mappa si ricentra solo quando cambia `fitKey` (ricerca di un indirizzo, scelta di una sede).
 *
 * Leaflet è usato direttamente (non tramite react-leaflet): la mappa si crea e si distrugge in un solo effetto,
 * così i rimontaggi di React (Strict Mode, ricaricamento a caldo, sezioni nascoste e ripristinate) non la rompono.
 */
function icona(n: number | string, attivo: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:999px;display:grid;place-items:center;font:600 12.5px/1 var(--font-sans,system-ui);color:#fff;background:${attivo ? "var(--c-accent,#0f6b5c)" : "var(--c-thread,#3a8f7f)"};box-shadow:0 0 0 3px rgba(255,255,255,.9),0 2px 8px rgba(0,0,0,.18)">${n}</div>`,
  });
}

export default function EventiMappa({
  items,
  selected,
  onSelect,
  onPick,
  pick,
  fitKey,
  className = "h-[360px]",
}: {
  items: EventoCC[];
  selected?: string | null;
  onSelect?: (placeKey: string, events: EventoCC[]) => void;
  onPick?: (lat: number, lng: number) => void;
  pick?: { lat: number; lng: number } | null;
  /** Selettore: cambia quando la mappa deve ricentrarsi sul punto (ricerca indirizzo, sede). */
  fitKey?: string;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const segnaposti = useRef<L.LayerGroup | null>(null);
  const punto = useRef<L.Marker | null>(null);
  const ultimaInquadratura = useRef<string | null>(null);
  // Le callback più recenti, senza ricreare la mappa.
  const cb = useRef({ onSelect, onPick });
  useEffect(() => {
    cb.current = { onSelect, onPick };
  });
  const selettore = Boolean(onPick);
  const gruppi = useMemo(() => perLuogo(items), [items]);
  const chiave = selettore ? `pick:${fitKey ?? ""}:${pick ? "con" : "senza"}` : `items:${gruppi.map((g) => `${g.lat.toFixed(4)},${g.lng.toFixed(4)}`).join("|")}`;

  // Creazione e distruzione della mappa: un solo effetto, idempotente.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const m = L.map(node, { center: [41.9, 12.5], zoom: 11, scrollWheelZoom: false, keyboard: !selettore, attributionControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(m);
    segnaposti.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => cb.current.onPick?.(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))));
    map.current = m;
    ultimaInquadratura.current = null;
    // La mappa può nascere in un contenitore che si anima: ricalcola le dimensioni appena è visibile.
    const t = setTimeout(() => m.invalidateSize(), 250);
    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
      segnaposti.current = null;
      punto.current = null;
    };
  }, [selettore]);

  // Segnaposto degli eventi (uno per luogo).
  useEffect(() => {
    const g = segnaposti.current;
    if (!g) return;
    g.clearLayers();
    for (const gr of gruppi) {
      const key = `${gr.lat.toFixed(4)},${gr.lng.toFixed(4)}`;
      L.marker([gr.lat, gr.lng], { icon: icona(gr.items.length, selected === key), keyboard: true, title: gr.name })
        .bindTooltip(gr.name, { direction: "top", offset: [0, -14] })
        .on("click", () => cb.current.onSelect?.(key, gr.items))
        .addTo(g);
    }
  }, [gruppi, selected, selettore]);

  // Punto scelto (selettore).
  const lat = pick?.lat ?? null;
  const lng = pick?.lng ?? null;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat == null || lng == null) {
      punto.current?.remove();
      punto.current = null;
      return;
    }
    if (punto.current) punto.current.setLatLng([lat, lng]);
    else punto.current = L.marker([lat, lng], { icon: icona("●", true), interactive: false }).addTo(m);
  }, [lat, lng, selettore]);

  // Inquadratura: solo quando cambia la chiave, mai a ogni aggiornamento della pagina o del modulo.
  useEffect(() => {
    const m = map.current;
    if (!m || ultimaInquadratura.current === chiave) return;
    ultimaInquadratura.current = chiave;
    const punti: [number, number][] = selettore ? (lat != null && lng != null ? [[lat, lng]] : []) : gruppi.map((g) => [g.lat, g.lng]);
    if (punti.length === 1) m.setView(punti[0], Math.max(m.getZoom(), 14));
    else if (punti.length > 1) m.fitBounds(L.latLngBounds(punti), { padding: [36, 36], maxZoom: 14 });
  }, [chiave, selettore, lat, lng, gruppi]);

  return <div ref={el} className={`overflow-hidden rounded-sheet border border-line ${selettore ? "cursor-crosshair" : ""} ${className}`} />;
}
