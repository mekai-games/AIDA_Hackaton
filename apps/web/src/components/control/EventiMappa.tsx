"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { type EventoCC, perLuogo } from "./eventi";

/**
 * Mappa degli eventi (Leaflet, tessere OpenStreetMap). Un segnaposto per luogo con il numero di eventi.
 * Con `onPick` un clic sulla mappa sceglie la posizione (modulo evento).
 */
function icona(n: number, attivo: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:999px;display:grid;place-items:center;font:600 12.5px/1 var(--font-sans,system-ui);color:#fff;background:${attivo ? "var(--c-accent,#0f6b5c)" : "var(--c-thread,#3a8f7f)"};box-shadow:0 0 0 3px rgba(255,255,255,.9),0 2px 8px rgba(0,0,0,.18)">${n}</div>`,
  });
}

function Inquadra({ punti }: { punti: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (punti.length === 1) map.setView(punti[0], 14);
    else if (punti.length > 1) map.fitBounds(L.latLngBounds(punti), { padding: [36, 36], maxZoom: 14 });
  }, [map, punti]);
  return null;
}

function Clic({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))) });
  return null;
}

export default function EventiMappa({
  items,
  selected,
  onSelect,
  onPick,
  pick,
  className = "h-[360px]",
}: {
  items: EventoCC[];
  selected?: string | null;
  onSelect?: (placeKey: string, events: EventoCC[]) => void;
  onPick?: (lat: number, lng: number) => void;
  pick?: { lat: number; lng: number } | null;
  className?: string;
}) {
  const gruppi = useMemo(() => perLuogo(items), [items]);
  const punti = useMemo<[number, number][]>(
    () => (pick ? [[pick.lat, pick.lng]] : gruppi.map((g) => [g.lat, g.lng] as [number, number])),
    [gruppi, pick],
  );
  return (
    <div className={`overflow-hidden rounded-sheet border border-line ${className}`}>
      <MapContainer center={[41.9, 12.5]} zoom={11} scrollWheelZoom={false} className="size-full" attributionControl>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
        <Inquadra punti={punti} />
        {gruppi.map((g) => {
          const key = `${g.lat.toFixed(4)},${g.lng.toFixed(4)}`;
          return (
            <Marker key={key} position={[g.lat, g.lng]} icon={icona(g.items.length, selected === key)} eventHandlers={{ click: () => onSelect?.(key, g.items) }} keyboard>
              <Tooltip direction="top" offset={[0, -14]}>{g.name}</Tooltip>
            </Marker>
          );
        })}
        {pick && <Marker position={[pick.lat, pick.lng]} icon={icona(1, true)} />}
        {onPick && <Clic onPick={onPick} />}
      </MapContainer>
    </div>
  );
}
