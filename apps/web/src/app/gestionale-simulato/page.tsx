"use client";
import { useEffect, useState } from "react";

type Alert = { id: string; event_type: string; payload: Record<string, string>; created_at: string };

/** Gestionale simulato dell'ente: pagina volutamente spoglia che riceve gli avvisi in uscita da Aida. */
export default function GestionaleSimulato() {
  const [items, setItems] = useState<Alert[]>([]);
  useEffect(() => {
    const load = () => fetch("/api/v1/integration/alerts").then((r) => r.json()).then((d) => setItems(d.items ?? []));
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);
  return (
    <main className="min-h-dvh bg-[#e9e9e9] p-6 font-mono text-[13px] text-[#222]">
      <div className="mx-auto max-w-3xl">
        <h1 className="border-b border-[#bbb] pb-2 text-[15px] font-bold">GESTIONALE SCREENING — ambiente simulato</h1>
        <p className="mt-2 text-[#555]">Avvisi ricevuti dall&apos;API di Aida (aggiornamento ogni 2 secondi). Sistema fittizio per mostrare l&apos;integrazione.</p>
        <table className="mt-4 w-full border-collapse bg-white">
          <thead><tr className="bg-[#d6d6d6] text-left"><th className="border border-[#bbb] px-2 py-1">Ricevuto</th><th className="border border-[#bbb] px-2 py-1">Evento</th><th className="border border-[#bbb] px-2 py-1">Contenuto</th></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={3} className="border border-[#bbb] px-2 py-3 text-[#777]">Nessun avviso ricevuto.</td></tr>}
            {items.map((a) => (
              <tr key={a.id}><td className="whitespace-nowrap border border-[#bbb] px-2 py-1">{new Date(a.created_at).toLocaleString("it-IT")}</td><td className="border border-[#bbb] px-2 py-1 font-bold uppercase">{a.event_type}</td><td className="border border-[#bbb] px-2 py-1">{Object.entries(a.payload).map(([k, v]) => `${k}: ${v}`).join(" | ")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
