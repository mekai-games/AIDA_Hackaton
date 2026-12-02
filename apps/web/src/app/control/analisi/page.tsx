"use client";
import { Loader2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { FiloAttesa } from "@/components/aida/Filo";
import { D, E, S } from "@/components/aida/motion";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface Canale { channel: string; label: string; attempts: number; answered: number; rate: number }
interface Ora { band: string; channel: string; attempts: number; answered: number }
interface Distretto { district: string; total: number; reached: number; confirmed: number; unreachable: number; returned: number }
interface Barriera { district: string; key: string; name: string; n: number }
interface Proposta { id: string; key: string; name: string; description: string; examples: string[]; people_count: number; status: string }
interface Dati { channels: Canale[]; hours: Ora[]; districts: Distretto[]; barriers: Barriera[]; proposals: Proposta[]; otherCount: number }
type Vista = "funziona" | "barriere" | "dove";

const FASCE = [
  { band: "Mattina (8–13)", breve: "Mattina", ore: "8–13", quando: "la mattina" },
  { band: "Pomeriggio (13–18)", breve: "Pomeriggio", ore: "13–18", quando: "il pomeriggio" },
  { band: "Sera (dopo le 18)", breve: "Sera", ore: "dopo le 18", quando: "dopo le 18" },
];
const NOME: Record<string, string> = { voce: "La chiamata", sms: "L'SMS", farmacia: "La farmacia", app: "L'app", lettera: "La lettera" };
const DISTRETTI = ["Centro", "Periferia Est", "Colline", "Litorale"];
const TONO_D = ["bg-teal-deep", "bg-sage-strong", "bg-[color-mix(in_oklab,var(--aida-sage)_50%,var(--aida-mint))]", "bg-mint"];

export default function AnalisiPage() {
  return <Suspense><Analisi /></Suspense>;
}

function Analisi() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const vista = (["funziona", "barriere", "dove"].includes(sp.get("vista") ?? "") ? sp.get("vista") : "funziona") as Vista;
  const { data, reload } = useApi<Dati>("/intelligence");
  useLiveRefresh(reload, (e) => e.type.startsWith("category") || e.type.startsWith("barrier") || e.type.startsWith("call"), 1500);
  return (
    <Pagina title="Analisi" actions={<Link href="/control/analisi/scenario" className="rounded-control px-3 py-2 text-[14px] font-medium text-accent hover:bg-calm">Scenario a 20 giorni</Link>}>
      <div className="-mt-3 border-b border-line">
        <Segmenti value={vista} onChange={(v) => router.replace(`${pathname}?vista=${v}`, { scroll: false })} options={[["funziona", "Cosa funziona"], ["barriere", "Cosa ferma le persone", data?.proposals.filter((p) => p.status === "pending").length || undefined], ["dove", "Dove"]]} />
      </div>
      {!data ? <FiloAttesa righe={5} className="mt-10 max-w-3xl" /> : (
        <AnimatePresence mode="wait">
          <motion.div key={vista} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve, ease: E.arrivo }} className="pt-9">
            {vista === "funziona" && <Funziona d={data} />}
            {vista === "barriere" && <Barriere d={data} onChange={() => reload(true)} />}
            {vista === "dove" && <Dove d={data} />}
          </motion.div>
        </AnimatePresence>
      )}
    </Pagina>
  );
}

function Lettura({ children, sotto }: { children: React.ReactNode; sotto?: React.ReactNode }) {
  return (
    <div className="max-w-3xl">
      <h2 className="font-display text-[32px] font-semibold leading-[1.16] tracking-[-0.03em]">{children}</h2>
      {sotto && <p className="mt-2 text-[16px] leading-relaxed text-ink-2">{sotto}</p>}
    </div>
  );
}

// ───────────── Cosa funziona: canali × fasce orarie ─────────────
function Funziona({ d }: { d: Dati }) {
  const reduce = useReducedMotion();
  const canali = [...d.channels].sort((a, b) => b.rate - a.rate);
  const cella = (ch: string, band: string) => d.hours.find((h) => h.channel === ch && h.band === band);
  const tasso = (h?: Ora) => (h && h.attempts ? h.answered / h.attempts : null);
  const voce = FASCE.map((f) => ({ f, h: cella("voce", f.band) })).filter((x) => x.h && x.h.attempts >= 5);
  const meglio = [...voce].sort((a, b) => tasso(b.h)! - tasso(a.h)!)[0];
  const peggio = [...voce].sort((a, b) => tasso(a.h)! - tasso(b.h)!)[0];
  const primo = canali[0];
  return (
    <>
      <Lettura
        sotto={
          <>
            {peggio && meglio && peggio.f.band !== meglio.f.band ? <>{peggio.f.breve === "Pomeriggio" ? "Di pomeriggio" : peggio.f.breve === "Mattina" ? "Di mattina" : "Di sera"} risponde {peggio.h!.answered === 1 ? "una persona" : `${peggio.h!.answered} persone`} su {peggio.h!.attempts}. </> : null}
            {primo ? <>{NOME[primo.channel] ?? primo.label} è il canale con più risposte: {fmtPct(primo.rate)}.</> : null}
          </>
        }
      >
        {meglio ? <>La chiamata funziona meglio {meglio.f.quando}: risponde <span className="whitespace-nowrap text-accent"><Cifra value={Math.round(tasso(meglio.h)! * 100)} />%</span> delle persone.</> : "Non ci sono ancora abbastanza contatti per leggere un andamento."}
      </Lettura>

      <div className="mt-12" role="table" aria-label="Risposte per canale e fascia oraria">
        <div className="grid grid-cols-[190px_minmax(0,1fr)_repeat(3,120px)] items-end gap-x-6 border-b border-line pb-2.5 text-[12.5px] text-ink-3" role="row">
          <span role="columnheader">Canale</span>
          <span role="columnheader">Risposte sul totale dei contatti</span>
          {FASCE.map((f) => <span key={f.band} role="columnheader" className="text-center">{f.breve}<span className="block text-[11.5px] text-ink-3/80">{f.ore}</span></span>)}
        </div>
        {canali.map((c, i) => {
          const celle = FASCE.map((f) => cella(c.channel, f.band));
          const top = Math.max(...celle.map((h) => tasso(h) ?? -1));
          return (
            <div key={c.channel} role="row" className="grid grid-cols-[190px_minmax(0,1fr)_repeat(3,120px)] items-center gap-x-6 border-b border-line py-5">
              <div role="cell"><p className="text-[15px] font-medium">{c.label}</p><p className="text-[12.5px] text-ink-3 tabular">{c.attempts} contatti</p></div>
              <div role="cell" className="flex items-center gap-4">
                <span className="relative h-3 flex-1">
                  <svg className="absolute inset-0 h-3 w-full overflow-visible" preserveAspectRatio="none"><line x1={`${c.rate * 100}%`} y1={6} x2="100%" y2={6} stroke="var(--c-line-strong)" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" /></svg>
                  <motion.span className="absolute left-0 top-[4.5px] h-[3px] rounded-full bg-accent" initial={reduce ? false : { width: 0 }} animate={{ width: `${c.rate * 100}%` }} transition={{ ...S.morbida, delay: reduce ? 0 : i * 0.08 }} />
                  <motion.span className="absolute top-[0.5px] size-[11px] -translate-x-1/2 rounded-full border-2 border-[color:var(--c-bg,transparent)] bg-accent" initial={false} animate={{ left: `${c.rate * 100}%` }} transition={S.morbida} />
                </span>
                <span className="cifra w-14 text-right text-[20px] font-semibold">{c.answered ? fmtPct(c.rate) : "—"}</span>
              </div>
              {celle.map((h, k) => {
                const t = tasso(h);
                const best = t != null && t === top && t > 0;
                return (
                  <div key={k} role="cell" className="flex flex-col items-center gap-1.5">
                    {t == null ? <span className="text-[13px] text-ink-3/60">—</span> : (
                      <>
                        <span className="grid size-11 place-items-center">
                          <motion.span className={cn("rounded-full", best ? "bg-accent" : "bg-thread/45")} initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ ...S.viva, delay: reduce ? 0 : 0.15 + k * 0.05 }} style={{ width: 8 + Math.sqrt(t) * 34, height: 8 + Math.sqrt(t) * 34 }} />
                        </span>
                        <span className={cn("text-[13.5px] tabular", best ? "font-semibold text-ink" : "text-ink-2")}>{fmtPct(t)}</span>
                        <span className="text-[11.5px] text-ink-3 tabular">{h!.answered} su {h!.attempts}</span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[12.5px] text-ink-3">Il cerchio è più grande dove risponde una quota più alta di persone. Il cerchio pieno è la fascia migliore di ogni canale.</p>
    </>
  );
}

// ───────────── Cosa ferma le persone: barriere e proposte ─────────────
function Barriere({ d, onChange }: { d: Dati; onChange: () => void }) {
  const user = useUser();
  const puoDecidere = ["institutional_operator", "administrator"].includes(user.role);
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState<string | null>(null);
  const [esito, setEsito] = useState<string | null>(null);
  const per = new Map<string, { key: string; name: string; n: number; d: Record<string, number> }>();
  for (const b of d.barriers) {
    const r = per.get(b.key) ?? { key: b.key, name: b.name, n: 0, d: {} };
    r.n += b.n;
    r.d[b.district] = (r.d[b.district] ?? 0) + b.n;
    per.set(b.key, r);
  }
  const veri = [...per.values()].filter((r) => r.key !== "altro").sort((a, b) => b.n - a.n);
  const righe = [...veri, ...[...per.values()].filter((r) => r.key === "altro")];
  const max = Math.max(1, ...veri.map((r) => r.n));
  const tot = righe.reduce((s, r) => s + r.n, 0);
  const inAttesa = d.proposals.filter((p) => p.status === "pending");
  const analizza = async () => {
    setBusy("analizza");
    setEsito(null);
    try {
      const r = await api<{ proposals?: unknown[] }>("/intelligence/analyze", { method: "POST", json: {} });
      setEsito(r.proposals && r.proposals.length ? null : "Nessun tema ricorrente trovato per ora.");
      onChange();
    } catch (e) {
      setEsito((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const decidi = async (id: string, decision: "approve" | "reject") => {
    setBusy(id);
    setEsito(null);
    try {
      await api(`/intelligence/proposals/${id}`, { json: { decision } });
      onChange();
    } catch (e) {
      setEsito((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Lettura sotto={tot ? <>Su {tot} motivi raccolti durante i contatti{veri[1] ? <>; segue «{veri[1].name.toLowerCase()}» con {veri[1].n}</> : null}.</> : undefined}>
        {veri[0] ? <>Il primo ostacolo è «{veri[0].name.toLowerCase()}»: lo dicono <Cifra value={veri[0].n} className="text-accent" /> persone.</> : "Nessun ostacolo raccolto finora."}
      </Lettura>

      {inAttesa.length > 0 && (
        <section className="mt-10 rounded-sheet bg-calm p-7" aria-label="Proposte di Aida">
          <h3 className="text-[15px] font-semibold">Aida propone {inAttesa.length === 1 ? "una nuova categoria" : `${inAttesa.length} nuove categorie`}</h3>
          <ul className="mt-4 divide-y divide-line-strong/40">
            {inAttesa.map((p) => (
              <motion.li key={p.id} layout className="flex flex-wrap items-start gap-x-8 gap-y-3 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[20px] font-semibold tracking-[-0.02em]">{p.name} <span className="ml-1 text-[14px] font-normal text-ink-3">{p.people_count} persone</span></p>
                  <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-ink-2">{p.description}</p>
                  {p.examples?.length > 0 && <p className="mt-2 max-w-xl text-[13.5px] italic leading-relaxed text-ink-3">{p.examples.slice(0, 2).map((x) => `«${x}»`).join("  ")}</p>}
                </div>
                {puoDecidere && (
                  <div className="flex gap-2 pt-1">
                    <Button disabled={busy === p.id} onClick={() => decidi(p.id, "approve")}>{busy === p.id && <Loader2 className="animate-spin" />}Approva</Button>
                    <Button variant="ghost" disabled={busy === p.id} onClick={() => decidi(p.id, "reject")}>Scarta</Button>
                  </div>
                )}
              </motion.li>
            ))}
          </ul>
          {esito && <p role="alert" className="mt-2 text-[13.5px] text-crit">{esito}</p>}
          <p className="mt-2 text-[12.5px] text-ink-3">Una categoria entra in uso solo dopo l&apos;approvazione di una persona.</p>
        </section>
      )}

      <div className="mt-12">
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-ink-3">
          {DISTRETTI.map((x, i) => <span key={x} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", TONO_D[i])} />{x}</span>)}
        </div>
        <ul>
          {righe.map((r, i) => (
            <li key={r.key} className="grid grid-cols-[230px_minmax(0,1fr)_44px] items-center gap-x-6 border-b border-line py-3.5">
              <span className={cn("truncate text-[15px]", r.key === "altro" ? "text-ink-3" : "font-medium")}>{r.key === "altro" ? "Senza categoria" : r.name}</span>
              <motion.span className="flex h-2.5 origin-left gap-0.5 overflow-hidden rounded-full" style={{ width: `${Math.min(1, r.n / max) * 100}%` }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: D.ampia, ease: E.arrivo, delay: reduce ? 0 : i * 0.04 }} title={DISTRETTI.map((x) => `${x}: ${r.d[x] ?? 0}`).join(" · ")}>
                {r.key === "altro" ? <span className="h-full w-full bg-line" /> : DISTRETTI.map((x, k) => (r.d[x] ? <span key={x} className={cn("h-full", TONO_D[k])} style={{ width: `${(r.d[x] / r.n) * 100}%` }} /> : null))}
              </motion.span>
              <span className="cifra text-right text-[17px] font-semibold">{r.n}</span>
            </li>
          ))}
        </ul>
        {d.otherCount > 0 && inAttesa.length === 0 && (
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <p className="text-[14px] text-ink-2">{d.otherCount} risposte non rientrano in nessuna categoria.</p>
            {puoDecidere && <Button variant="secondary" disabled={busy === "analizza"} onClick={analizza}>{busy === "analizza" && <Loader2 className="animate-spin" />}{busy === "analizza" ? "Aida sta leggendo" : "Cerca temi ricorrenti"}</Button>}
            {esito && <span className="text-[13px] text-ink-3">{esito}</span>}
          </div>
        )}
      </div>
    </>
  );
}

// ───────────── Dove: distretti ─────────────
function Dove({ d }: { d: Dati }) {
  const reduce = useReducedMotion();
  const righe = [...d.districts].sort((a, b) => a.reached / Math.max(1, a.total) - b.reached / Math.max(1, b.total));
  const ultimo = righe[0];
  const resi = [...d.districts].sort((a, b) => b.returned - a.returned)[0];
  return (
    <>
      <Lettura sotto={resi && resi.returned > 0 ? <>{resi.district === ultimo?.district ? "Nello stesso distretto" : `In ${resi.district}`} {resi.returned} lettere sono tornate indietro: lì la posta non basta.</> : undefined}>
        {ultimo ? <>{ultimo.district} è il distretto meno raggiunto: <Cifra value={ultimo.reached} className="text-accent" /> persone su {ultimo.total}.</> : "Nessun distretto con inviti."}
      </Lettura>
      <ul className="mt-12">
        {righe.map((r, i) => {
          const t = Math.max(1, r.total);
          return (
            <li key={r.district} className="grid grid-cols-[170px_minmax(0,1fr)_250px] items-center gap-x-8 border-b border-line py-6">
              <div><p className="font-display text-[19px] font-semibold tracking-[-0.02em]">{r.district}</p><p className="text-[12.5px] text-ink-3 tabular">{r.total} inviti</p></div>
              <div>
                <span className="relative block h-3">
                  <svg className="absolute inset-0 h-3 w-full overflow-visible" preserveAspectRatio="none"><line x1={`${(r.reached / t) * 100}%`} y1={6} x2="100%" y2={6} stroke="var(--c-line-strong)" strokeWidth={2} strokeDasharray="2 7" strokeLinecap="round" /></svg>
                  <motion.span className="absolute left-0 top-[4.5px] h-[3px] rounded-full bg-thread" initial={reduce ? false : { width: 0 }} animate={{ width: `${(r.reached / t) * 100}%` }} transition={{ ...S.morbida, delay: reduce ? 0 : i * 0.08 }} />
                  <motion.span className="absolute left-0 top-[4.5px] h-[3px] rounded-full bg-accent" initial={reduce ? false : { width: 0 }} animate={{ width: `${(r.confirmed / t) * 100}%` }} transition={{ ...S.morbida, delay: reduce ? 0 : 0.1 + i * 0.08 }} />
                  <span className="absolute top-[0.5px] size-[11px] -translate-x-1/2 rounded-full bg-accent" style={{ left: `${(r.confirmed / t) * 100}%` }} />
                  <span className="absolute top-[0.5px] size-[11px] -translate-x-1/2 rounded-full bg-thread" style={{ left: `${(r.reached / t) * 100}%` }} />
                </span>
                <p className="mt-2.5 text-[13px] text-ink-2 tabular"><span className="font-semibold text-ink">{r.confirmed}</span> confermate · <span className="font-semibold text-ink">{r.reached}</span> raggiunte <span className="text-ink-3">({fmtPct(r.reached / t)})</span></p>
              </div>
              <p className="text-[13px] leading-relaxed text-ink-3">
                {r.returned > 0 ? <>{r.returned} lettere tornate indietro</> : "nessuna lettera tornata"}
                {r.unreachable > 0 && <><br /><Link href={`/control/persone?district=${encodeURIComponent(r.district)}`} className="text-persona-text hover:underline">{r.unreachable === 1 ? "per 1 serve una persona" : `per ${r.unreachable} serve una persona`}</Link></>}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[12.5px] text-ink-3">Statistiche aggregate per distretto. Nessun punteggio di rischio sulle singole persone.</p>
    </>
  );
}
