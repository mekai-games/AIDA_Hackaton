"use client";
import { Loader2, Plus, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FiloAttesa, FiloCampagna } from "@/components/aida/Filo";
import { D, E, S, passo } from "@/components/aida/motion";
import { periodo, STATO_CAMPAGNA } from "@/components/control/campagna";
import { Pagina, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface Campagna { id: string; name: string; programLabel: string; status: string; district: string | null; total: number; reached: number; confirmed: number; presented: number; starts_on: string; ends_on: string }

export default function Campagne() {
  const user = useUser();
  const { data, reload } = useApi<{ items: Campagna[] }>("/campaigns");
  useLiveRefresh(reload, (e) => e.type.startsWith("campaign") || e.type.startsWith("appointment") || e.type.startsWith("invitation"), 900);
  const [nuova, setNuova] = useState(false);
  const puoCreare = user.role === "institutional_operator";
  return (
    <Pagina title="Campagne" actions={puoCreare && <Button onClick={() => setNuova(true)}><Plus />Nuova campagna</Button>}>
      {!data ? <FiloAttesa righe={4} /> : data.items.length === 0 ? (
        <p className="py-14 text-center text-[15px] text-ink-3">Nessuna campagna. Creane una per iniziare a invitare le persone.</p>
      ) : (
        <ul className="-mt-2">
          {data.items.map((c, i) => {
            const st = STATO_CAMPAGNA[c.status] ?? STATO_CAMPAGNA.closed;
            return (
              <motion.li key={c.id} {...passo(i)}>
                <Link href={`/control/campagne/${c.id}`} className="group grid items-center gap-x-14 gap-y-5 border-b border-line py-8 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
                  <div className="min-w-0">
                    <h2 className="font-display text-[21px] font-semibold leading-snug tracking-[-0.02em] underline-offset-4 group-hover:underline">{c.name}</h2>
                    <p className="mt-1 text-[13.5px] text-ink-3">{c.programLabel} · {c.district ?? "tutti i distretti"}</p>
                    <p className="mt-2.5 flex items-center gap-2 text-[13.5px] text-ink-2"><span className={cn("size-2 rounded-full", st.punto)} />{st.parola}{c.status !== "closed" && <span className="text-ink-3">· {periodo(c)}</span>}</p>
                  </div>
                  {c.total > 0 ? (
                    <FiloCampagna total={c.total} tappe={[{ key: "presentate", label: "presentate", value: c.presented }, { key: "confermate", label: "confermate", value: c.confirmed }, { key: "raggiunte", label: "raggiunte", value: c.reached }]} />
                  ) : (
                    <div>
                      <svg className="h-3 w-full overflow-visible" preserveAspectRatio="none"><line x1="0" y1="6" x2="100%" y2="6" stroke="var(--c-line-strong)" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" /></svg>
                      <p className="mt-3 text-[13.5px] text-ink-3">{c.status === "closed" ? "Conclusa senza inviti registrati." : "Nessun invito ancora. Apri la campagna per caricare le persone."}</p>
                    </div>
                  )}
                </Link>
              </motion.li>
            );
          })}
        </ul>
      )}
      <AnimatePresence>{nuova && <NuovaCampagna onClose={() => setNuova(false)} />}</AnimatePresence>
    </Pagina>
  );
}

// ───────────── Nuova campagna: foglio in tre passi ─────────────
const PASSI = ["Cosa", "Dove e quando", "Chi invitare"];
const PROGRAMMI: [string, string][] = [["mammografia", "Mammografia"], ["cervicale", "Screening cervicale"], ["giornata", "Giornata di prevenzione"]];
const DISTRETTI = ["", "Centro", "Periferia Est", "Colline", "Litorale"];
const campo = "mt-1.5 h-11 w-full rounded-control bg-sunken px-3.5 text-[15px] outline-none transition-shadow placeholder:text-ink-3/70 focus:ring-2 focus:ring-thread";

function Scelta<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup">
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cn("h-10 rounded-control px-3.5 text-[14px] transition-colors", value === k ? "bg-accent font-medium text-accent-contrast" : "bg-sunken text-ink-2 hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

function NuovaCampagna({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [passoN, setPassoN] = useState(0);
  const [f, setF] = useState({ name: "", program: "mammografia", description: "", district: "", startsOn: "", endsOn: "" });
  const [csv, setCsv] = useState<{ nome: string; testo: string; righe: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const primo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    primo.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const ok = [f.name.trim().length >= 3, Boolean(f.startsOn && f.endsOn && f.endsOn >= f.startsOn), true][passoN];
  const leggi = async (file?: File | null) => {
    if (!file) return;
    const testo = await file.text();
    // Come il server: righe non vuote, e la prima conta come intestazione solo se nomina le colonne («nome»).
    const righe = testo.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    setCsv({ nome: file.name, testo, righe: righe.length - (righe[0]?.toLowerCase().includes("nome") ? 1 : 0) });
  };
  // Se la campagna è già stata creata e si è fermato solo l'import, il nuovo tentativo riprende da lì (niente doppioni).
  const creata = useRef<string | null>(null);
  const crea = async () => {
    setBusy(true);
    setErr(null);
    try {
      creata.current ??= (await api<{ id: string }>("/campaigns", { json: { name: f.name.trim(), program: f.program, district: f.district || null, ...(f.description.trim() ? { description: f.description.trim() } : {}), startsOn: f.startsOn, endsOn: f.endsOn } })).id;
      const id = creata.current;
      if (csv) await api(`/campaigns/${id}/import`, { method: "POST", body: csv.testo, headers: { "content-type": "text/csv" } });
      router.push(`/control/campagne/${id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-night/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} onClick={onClose} />
      <motion.form
        role="dialog" aria-modal="true" aria-label="Nuova campagna"
        className="fixed inset-y-3 right-3 z-50 flex w-[min(500px,calc(100vw-24px))] flex-col rounded-sheet bg-surface shadow-[var(--shadow-sopra)]"
        initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida}
        onSubmit={(e) => { e.preventDefault(); if (!ok) return; if (passoN < 2) setPassoN(passoN + 1); else void crea(); }}
      >
        <header className="flex items-center justify-between px-8 pt-7">
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">Nuova campagna</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid size-9 place-items-center rounded-control text-ink-3 hover:bg-sunken hover:text-ink"><X className="size-[18px]" /></button>
        </header>
        <ol className="mt-6 flex items-center px-8" aria-label="Passi">
          {PASSI.map((p, i) => (
            <li key={p} className={cn("flex items-center", i < PASSI.length - 1 && "flex-1")} aria-current={i === passoN ? "step" : undefined}>
              <button type="button" disabled={i > passoN} onClick={() => setPassoN(i)} className="flex items-center gap-2 text-[13.5px] disabled:cursor-default">
                <span className={cn("size-2.5 rounded-full transition-colors", i <= passoN ? "bg-accent" : "border-[1.5px] border-line-strong")} />
                <span className={cn(i === passoN ? "font-semibold text-ink" : "text-ink-3")}>{p}</span>
              </button>
              {i < PASSI.length - 1 && <span className={cn("mx-3 h-0 flex-1 border-t-2", i < passoN ? "border-accent" : "border-dashed border-line-strong")} />}
            </li>
          ))}
        </ol>

        <div className="flex-1 overflow-y-auto px-8 pb-4 pt-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={passoN} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: D.breve, ease: E.arrivo }} className="space-y-6">
              {passoN === 0 && (
                <>
                  <label className="block text-[13.5px] text-ink-2">Nome della campagna<input ref={primo} required minLength={3} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={campo} placeholder="Giornata di prevenzione Colline" /></label>
                  <div className="text-[13.5px] text-ink-2">Programma<Scelta value={f.program} onChange={(v) => setF({ ...f, program: v })} options={PROGRAMMI} /></div>
                  <label className="block text-[13.5px] text-ink-2">Nota per chi lavora alla campagna <span className="text-ink-3">(facoltativa)</span><textarea value={f.description} maxLength={500} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} className={cn(campo, "h-auto resize-none py-3")} /></label>
                </>
              )}
              {passoN === 1 && (
                <>
                  <div className="text-[13.5px] text-ink-2">Distretto<Scelta value={f.district} onChange={(v) => setF({ ...f, district: v })} options={DISTRETTI.map((d) => [d, d || "Tutti"] as [string, string])} /></div>
                  <div className="grid grid-cols-2 gap-4">
                    <label className="block text-[13.5px] text-ink-2">Inizio<input type="date" required value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} className={campo} /></label>
                    <label className="block text-[13.5px] text-ink-2">Fine<input type="date" required min={f.startsOn || undefined} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} className={campo} /></label>
                  </div>
                  {f.startsOn && f.endsOn && f.endsOn < f.startsOn && <p className="text-[13px] text-crit">La fine viene prima dell&apos;inizio.</p>}
                </>
              )}
              {passoN === 2 && (
                <>
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); void leggi(e.dataTransfer.files[0]); }}
                    className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-sheet border-2 border-dashed px-6 py-10 text-center transition-colors", csv ? "border-accent bg-calm" : "border-line-strong hover:border-thread hover:bg-calm")}
                  >
                    <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => void leggi(e.target.files?.[0])} />
                    <Upload className="size-5 text-ink-3" />
                    {csv ? <><span className="text-[15px] font-medium">{csv.righe} {csv.righe === 1 ? "persona pronta" : "persone pronte"}</span><span className="text-[12.5px] text-ink-3">{csv.nome} · scegli un altro file per sostituirlo</span></> : <><span className="text-[15px] font-medium">Carica l&apos;elenco delle persone</span><span className="text-[12.5px] text-ink-3">File CSV, trascinato qui o scelto dal computer</span></>}
                  </label>
                  <p className="text-[12.5px] leading-relaxed text-ink-3">Colonne: nome; cognome; anno_nascita; distretto; cellulare; fisso; lingua. Puoi anche saltare questo passo e caricare l&apos;elenco più tardi dalla campagna.</p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="flex items-center gap-3 border-t border-line px-8 py-5">
          {passoN > 0 && <Button type="button" variant="ghost" size="lg" onClick={() => setPassoN(passoN - 1)}>Indietro</Button>}
          <span className="flex-1 text-right text-[12.5px] text-ink-3">{err ? <span className="text-crit">{err}</span> : passoN === 2 ? "Parte in bozza: la attivi tu." : null}</span>
          <Button type="submit" size="lg" disabled={!ok || busy}>{busy && <Loader2 className="animate-spin" />}{passoN < 2 ? "Avanti" : "Crea in bozza"}</Button>
        </footer>
      </motion.form>
    </>
  );
}
