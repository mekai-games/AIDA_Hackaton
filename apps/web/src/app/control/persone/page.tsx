"use client";
import { Check, Loader2, Search, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { FiloAttesa, FiloStato, parolaStato } from "@/components/aida/Filo";
import { D, E, S } from "@/components/aida/motion";
import { PersonPanel } from "@/components/control/PersonPanel";
import { Segmenti } from "@/components/control/Segmenti";
import { NotaContesto } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, ApiError, useApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface Row {
  id: string;
  citizenId: string;
  name: string;
  age: number;
  district: string;
  demo: string | null;
  status: string;
  letterReturned: boolean;
  hasMobile: boolean;
  appointment: { label: string; site: string; status: string } | null;
  next: { headline: string; channel: string | null; status: string } | null;
}
interface List { total: number; page: number; pageSize: number; bucketCounts: Record<string, number>; items: Row[] }
type Bucket = "da_raggiungere" | "in_attesa" | "confermate" | "chiuse" | "tutte";

const STATI: [string, string][] = [["inviato", "Invito inviato"], ["raggiunta", "Raggiunta"], ["confermato", "Confermata"], ["spostato", "Spostata"], ["presentata", "Presentata"], ["rifiutato", "Ha detto no"], ["gia_fatto", "Già fatto"], ["irraggiungibile", "Irraggiungibile"], ["disdetto", "Disdetta"]];

function Page() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const bucket = (sp.get("bucket") as Bucket) ?? "da_raggiungere";
  const persona = sp.get("persona");
  const chiama = sp.get("chiama") === "1";
  const district = sp.get("district") ?? "";
  const status = sp.get("status") ?? "";
  const sort = sp.get("sort") ?? "";
  const campaignId = sp.get("campaignId") ?? "";
  const page = Number(sp.get("page") ?? 1);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [debounced, setDebounced] = useState(q);
  const [filtri, setFiltri] = useState(Boolean(district || status || sort));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 220);
    return () => clearTimeout(t);
  }, [q]);
  const set = useCallback(
    (patch: Record<string, string | null>) => {
      const n = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) n.set(k, v);
        else n.delete(k);
      }
      if (!("page" in patch) && !("persona" in patch)) n.delete("page");
      router.replace(`${pathname}?${n.toString()}`, { scroll: false });
    },
    [sp, router, pathname],
  );
  const qs = useMemo(
    () => new URLSearchParams({ ...(bucket !== "tutte" && !status && !debounced ? { bucket } : {}), ...(status && { status }), ...(district && { district }), ...(debounced && { q: debounced }), ...(sort && { sort }), ...(campaignId && { campaignId }), page: String(page), pageSize: "25" }).toString(),
    [bucket, status, district, debounced, sort, campaignId, page],
  );
  const { data, loading, reload } = useApi<List>(`/invitations?${qs}`);
  useLiveRefresh(reload, (e) => Boolean(e.invitationId || e.citizenId));
  const bc = data?.bucketCounts;

  async function bulkSms() {
    if (!data) return;
    const rows = data.items.filter((r) => selected.has(r.id));
    let ok = 0;
    setBulk("Invio in corso…");
    for (const r of rows) {
      try {
        if ((await api<{ sent: boolean }>(`/invitations/${r.id}/sms`, { json: {} })).sent) ok++;
      } catch {
        /* bloccato dal Guardian: conteggiato sotto */
      }
    }
    setBulk(`${ok} SMS simulati inviati${rows.length - ok ? ` · ${rows.length - ok} non inviati (nessun cellulare o limite di contatti)` : ""}`);
    setSelected(new Set());
    void reload(true);
  }

  return (
    <div className="flex min-h-dvh">
      <div className="mx-auto w-full min-w-0 max-w-[1180px] flex-1 px-10 pb-8 pt-9">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-[28px] font-semibold tracking-[-0.03em]">Persone</h1>
          <div className="flex items-center gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input value={q} onChange={(e) => { setQ(e.target.value); set({ q: e.target.value || null }); }} placeholder="Cerca per nome" className="h-10 w-60 rounded-control bg-surface pl-9 pr-3 text-[14px] shadow-xs outline-none focus:ring-2 focus:ring-thread" />
            </label>
            <button onClick={() => setFiltri((f) => !f)} aria-expanded={filtri} className={cn("inline-flex h-10 items-center gap-2 rounded-control px-3 text-[14px]", filtri ? "bg-calm text-ink" : "text-ink-2 hover:bg-calm")}>
              <SlidersHorizontal className="size-4" />Filtri
            </button>
          </div>
        </header>

        <AnimatePresence initial={false}>
          {filtri && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="overflow-hidden">
              <div className="flex flex-wrap gap-2 pt-4 text-[13.5px]">
                <select value={district} onChange={(e) => set({ district: e.target.value || null })} className="h-9 rounded-control bg-surface px-2.5 shadow-xs" aria-label="Distretto">
                  <option value="">Tutti i distretti</option>
                  {["Centro", "Periferia Est", "Colline", "Litorale"].map((d) => <option key={d}>{d}</option>)}
                </select>
                <select value={status} onChange={(e) => set({ status: e.target.value || null })} className="h-9 rounded-control bg-surface px-2.5 shadow-xs" aria-label="Stato preciso">
                  <option value="">Qualsiasi stato</option>
                  {STATI.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <select value={sort} onChange={(e) => set({ sort: e.target.value || null })} className="h-9 rounded-control bg-surface px-2.5 shadow-xs" aria-label="Ordine">
                  <option value="">Ordine consigliato</option>
                  <option value="nome">Per nome</option>
                  <option value="appuntamento">Per data dell&apos;appuntamento</option>
                  <option value="contatto">Per ultimo contatto</option>
                  <option value="eta">Per età</option>
                </select>
                {(district || status || sort) && <button onClick={() => set({ district: null, status: null, sort: null })} className="h-9 px-2 text-ink-3 hover:text-ink">Azzera</button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {campaignId && <p className="mt-4 text-[13.5px] text-ink-2">Solo le persone di una campagna. <button onClick={() => set({ campaignId: null })} className="font-medium text-accent hover:underline">Mostra tutte</button></p>}

        <div className="mt-6 overflow-x-auto border-b border-line">
          <Segmenti
            value={status || debounced ? "tutte" : bucket}
            onChange={(v) => set({ bucket: v === "da_raggiungere" ? null : v, status: null })}
            options={[["da_raggiungere", "Da raggiungere", bc?.da_raggiungere], ["in_attesa", "In attesa di risposta", bc?.in_attesa], ["confermate", "Confermate", bc?.confermate], ["chiuse", "Concluse", bc?.chiuse], ["tutte", "Tutte"]]}
          />
        </div>

        {!data ? (
          <FiloAttesa righe={6} className="mt-8" />
        ) : data.items.length === 0 ? (
          <p className="py-16 text-center text-[15px] text-ink-3">Nessuna persona qui. {debounced ? "Controlla il nome cercato." : "Prova un altro gruppo."}</p>
        ) : (
          <ul className={cn("transition-opacity", loading && "opacity-70")}>
            {data.items.map((r, i) => (
              <Riga key={r.id} r={r} i={i} compact={Boolean(persona)} active={persona === r.citizenId} selected={selected.has(r.id)} onSelect={(on) => setSelected((s) => { const n = new Set(s); if (on) n.add(r.id); else n.delete(r.id); return n; })} onOpen={(call) => set({ persona: r.citizenId, chiama: call ? "1" : null })} onDone={() => reload(true)} />
            ))}
          </ul>
        )}

        {data && data.total > data.pageSize && (
          <div className="mt-5 flex items-center justify-between text-[13px] text-ink-3">
            <span className="tabular">{(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} di {data.total}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>Precedenti</Button>
              <Button size="sm" variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => set({ page: String(page + 1) })}>Successive</Button>
            </div>
          </div>
        )}
        <NotaContesto />
      </div>

      <AnimatePresence>
        {(selected.size > 0 || bulk) && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={S.morbida} className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-sheet bg-night px-5 py-3 text-[14px] text-white shadow-sopra">
            {bulk ?? `${selected.size} persone selezionate`}
            {!bulk && <Button size="sm" variant="soft" onClick={bulkSms}>Invia SMS</Button>}
            <button onClick={() => { setSelected(new Set()); setBulk(null); }} className="text-white/70 hover:text-white">Chiudi</button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {persona && (
          <motion.aside key="scheda" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida} className="sticky top-0 z-20 h-dvh w-[min(540px,46vw)] shrink-0 overflow-hidden shadow-sopra">
            <PersonPanel key={persona} citizenId={persona} autoCall={chiama} onClose={() => set({ persona: null, chiama: null })} />
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

function Riga({ r, i, active, compact, selected, onSelect, onOpen, onDone }: { r: Row; i: number; active: boolean; compact: boolean; selected: boolean; onSelect: (on: boolean) => void; onOpen: (call?: boolean) => void; onDone: () => void }) {
  const [sms, setSms] = useState<"idle" | "busy" | "sent" | string>("idle");
  const send = async () => {
    setSms("busy");
    try {
      const res = await api<{ sent: boolean; reason?: string }>(`/invitations/${r.id}/sms`, { json: {} });
      setSms(res.sent ? "sent" : res.reason ?? "Non inviato");
      setTimeout(onDone, 1500);
    } catch (e) {
      setSms((e as ApiError).message);
    }
  };
  const agibile = r.next && ["contattare", "attendere"].includes(r.next.status);
  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: D.media, ease: E.arrivo, delay: Math.min(i, 8) * 0.03 }}
      className={cn("group relative grid cursor-pointer items-center gap-5 border-b border-line px-3 py-3.5 transition-colors", compact ? "grid-cols-[minmax(0,1fr)_150px_116px]" : "grid-cols-[minmax(0,1.25fr)_150px_minmax(0,1.2fr)_minmax(0,1fr)_116px]", active ? "bg-calm" : "hover:bg-surface")}
      onClick={() => onOpen(false)}
    >
      <label className={cn("absolute -left-5 top-1/2 -translate-y-1/2 p-1 transition-opacity", selected ? "opacity-100" : "opacity-0 focus-within:opacity-100 group-hover:opacity-100")} onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Seleziona ${r.name}`} className="size-4 accent-[var(--c-accent)]" />
      </label>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-medium">{r.name}</p>
        <p className="truncate text-[12.5px] text-ink-3">{r.age} anni · {r.district}</p>
      </div>
      <div>
        <FiloStato status={r.status} width={132} />
        <p className={cn("mt-1 truncate text-[12.5px]", r.status === "irraggiungibile" ? "text-persona-text" : "text-ink-3")}>{parolaStato(r.status)}{r.letterReturned && r.status === "inviato" ? " · lettera tornata" : ""}</p>
      </div>
      {!compact && <p className="truncate text-[14px] text-ink-2">{r.next ? r.next.headline : r.status === "confermato" || r.status === "spostato" ? "Promemoria il giorno prima" : "—"}</p>}
      {!compact && (
        <div className="min-w-0 text-[13.5px] text-ink-2">
          {r.appointment ? <><p className="truncate">{r.appointment.label}</p><p className="truncate text-[12.5px] text-ink-3">{r.appointment.site}</p></> : "—"}
        </div>
      )}
      <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
        {sms === "sent" ? (
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ok"><Check className="size-4" />Inviato</motion.span>
        ) : sms !== "idle" && sms !== "busy" ? (
          <span className="text-right text-[12px] leading-tight text-persona-text">{sms}</span>
        ) : agibile && r.next?.channel === "voce" ? (
          <Button size="sm" onClick={() => onOpen(true)}>Chiama</Button>
        ) : agibile && r.next?.channel === "sms" ? (
          <Button size="sm" variant="secondary" disabled={sms === "busy"} onClick={send}>{sms === "busy" && <Loader2 className="animate-spin" />}Invia SMS</Button>
        ) : null}
      </div>
    </motion.li>
  );
}

export default function PersonePage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
