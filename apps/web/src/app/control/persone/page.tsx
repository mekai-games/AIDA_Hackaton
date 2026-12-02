"use client";
import { ChevronDown, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { Cifra } from "@/components/aida/Cifra";
import { FiloAttesa } from "@/components/aida/Filo";
import { D, E, S } from "@/components/aida/motion";
import { PersonPanel } from "@/components/control/PersonPanel";
import { NotaContesto, useUser } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { fmtAgo } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface Persona { id: string; name: string; sub: string }
interface Candidato { id: string; name: string; score: number; reasons: string[]; load: number; capacity: number }
interface Proposta { scelto: Candidato | null; alternative: Candidato[]; bisogni: string[] }
interface CasiEnte {
  ruolo: "ente";
  segue: { persone: number; oggi: number; confermate_oggi: number };
  daAffidare: { id: string; persona: Persona | null; motivo: string; dal: string; proposta: Proposta | null }[];
  daRivedere: { tipo: "intervento" | "fatto"; id: string; kind: string; alta: boolean; persona: Persona | null; titolo: string; dettaglio: string; dal: string }[];
  particolari: { id: string; persona: Persona; motivo: string }[];
  affidati: { id: string; persona: Persona | null; volontario: string; motivo: string; dal: string }[];
}
interface CasiRete {
  ruolo: "associazione";
  affidati: { id: string; persona: Persona | null; volontario: string; motivo: string; dal: string; perche: string[] }[];
  richieste: { id: string; kind: string; messaggio: string; stato: string; chi: string | null; dal: string; assegnata: string | null }[];
  volontari: { id: string; name: string; districts: string[]; load: number; capacity: number }[];
}
interface AlLavoro { attivo: boolean; ultimo: { at: string; testo: string } | null }

const RILEVANTI = /^(intervention|fact|support|community|autopilot)\./;
/** «da 3 min», «da ieri»: da quanto un caso è in mano a qualcuno. */
const da = (d: string) => {
  const a = fmtAgo(d);
  return a === "adesso" ? "da poco" : a === "ieri" ? "da ieri" : `da ${a.replace(/ fa$/, "")}`;
};
const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function Page() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const user = useUser();
  const persona = sp.get("persona");
  const apri = useCallback((id: string | null) => {
    const n = new URLSearchParams(sp.toString());
    if (id) n.set("persona", id);
    else n.delete("persona");
    n.delete("chiama");
    router.replace(`${pathname}?${n.toString()}`, { scroll: false });
  }, [sp, router, pathname]);
  const { data, reload } = useApi<CasiEnte | CasiRete>("/casi");
  useLiveRefresh(reload, (e) => RILEVANTI.test(e.type), 500);
  const staff = user.role !== "association_operator";

  return (
    <div className="flex min-h-dvh">
      <div className="mx-auto w-full min-w-0 max-w-[1120px] flex-1 px-10 pb-8 pt-9">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-[28px] font-semibold tracking-[-0.03em]">Casi</h1>
          <StatoAlLavoro />
        </header>
        {!data ? <FiloAttesa righe={6} className="mt-10" /> : data.ruolo === "ente" ? <VistaEnte d={data} apri={apri} reload={() => reload(true)} aperta={persona} /> : <VistaRete d={data} reload={() => reload(true)} />}
        <NotaContesto />
      </div>
      <AnimatePresence>
        {persona && staff && (
          <motion.aside key="scheda" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={S.morbida} className="sticky top-0 z-20 h-dvh w-[min(520px,44vw)] shrink-0 overflow-hidden shadow-sopra">
            <PersonPanel key={persona} citizenId={persona} onClose={() => apri(null)} />
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Lo stato del ciclo automatico: Aida lavora da sola, qui si vede l'ultima cosa che ha fatto. */
function StatoAlLavoro() {
  const { data, reload } = useApi<AlLavoro>("/control/autopilota");
  useLiveRefresh(reload, undefined, 1200);
  if (!data) return null;
  return (
    <Link href="/control/dal-vivo" className="group flex items-center gap-2.5 rounded-full bg-surface py-1.5 pl-3 pr-4 text-[13px] shadow-xs transition-colors hover:bg-calm">
      <span className="relative grid size-2.5 place-items-center">
        {data.attivo && <span className="absolute inset-0 rounded-full bg-thread motion-safe:animate-ping" />}
        <span className={cn("relative size-2 rounded-full", data.attivo ? "bg-thread" : "bg-ink-3/50")} />
      </span>
      <span className="font-medium">{data.attivo ? "Aida al lavoro" : "Aida in pausa"}</span>
      {data.ultimo && <span className="max-w-[260px] truncate text-ink-3">· {data.ultimo.testo}, {fmtAgo(data.ultimo.at)}</span>}
    </Link>
  );
}

// ───────────── Ente ─────────────
function VistaEnte({ d, apri, reload, aperta }: { d: CasiEnte; apri: (id: string) => void; reload: () => void; aperta: string | null }) {
  const totale = d.daAffidare.length + d.daRivedere.length + d.particolari.length;
  return (
    <>
      <section className="mt-9 max-w-[860px]">
        <h2 className="font-display text-[36px] font-semibold leading-[1.14] tracking-[-0.035em]">
          Aida segue da sola <Cifra value={d.segue.persone} className="text-accent" /> persone.{" "}
          {totale ? <><Cifra value={totale} className="text-persona-text" /> {totale === 1 ? "caso ha" : "casi hanno"} bisogno di te.</> : "Nessun caso ha bisogno di te."}
        </h2>
        <p className="mt-3 max-w-[640px] text-[16px] leading-relaxed text-ink-2">
          Oggi ha fatto {d.segue.oggi} {d.segue.oggi === 1 ? "contatto" : "contatti"} e {d.segue.confermate_oggi} {d.segue.confermate_oggi === 1 ? "persona ha" : "persone hanno"} confermato senza operatore. Chiamate, SMS e promemoria partono da soli: qui arriva solo ciò che serve a una persona.
        </p>
      </section>

      <Sezione titolo="Da affidare a un volontario" conta={d.daAffidare.length} spiega="Nessuna risposta dopo tutta la cascata. Aida ha scelto chi può raggiungerle di persona: confermi tu." vuoto="Nessuno da affidare: Aida sta raggiungendo tutte le persone.">
        {d.daAffidare.map((c) => <RigaAffido key={c.id} c={c} apri={apri} aperta={aperta} onDone={reload} />)}
      </Sezione>

      <Sezione titolo="Da rivedere" conta={d.daRivedere.length} spiega="Richieste di parlare con qualcuno, fatti delicati da confermare, segnalazioni del Guardian." vuoto="Niente da rivedere.">
        {d.daRivedere.map((c) => <RigaRivedi key={`${c.tipo}-${c.id}`} c={c} apri={apri} aperta={aperta} onDone={reload} />)}
      </Sezione>

      <Sezione titolo="Casi particolari" conta={d.particolari.length} spiega="Persone che nessun canale può raggiungere: numeri mancanti o errati, lettere tornate indietro." vuoto="Nessun caso particolare.">
        {d.particolari.map((c) => <RigaParticolare key={c.id} c={c} apri={apri} aperta={aperta} onDone={reload} />)}
      </Sezione>

      <Sezione titolo="Affidati ai volontari" conta={d.affidati.length} spiega="In mano alla rete: tornano qui con un esito, poi Aida riprende da lì." vuoto="Nessun caso affidato in questo momento.">
        {d.affidati.map((c) => (
          <Riga key={c.id} persona={c.persona} apri={apri} aperta={aperta} testo={<>Con <b className="font-medium text-ink">{c.volontario}</b> · {da(c.dal)}</>}>
            <Chiudi id={c.id} onDone={reload} etichetta="Chiudi con esito" />
          </Riga>
        ))}
      </Sezione>
    </>
  );
}

function Sezione({ titolo, conta, spiega, vuoto, children }: { titolo: string; conta: number; spiega: string; vuoto: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <div className="flex items-baseline gap-3">
        <h2 className="font-display text-[21px] font-semibold tracking-[-0.02em]">{titolo}</h2>
        {conta > 0 && <span className="cifra text-[15px] text-ink-3">{conta}</span>}
      </div>
      <p className="mt-1 max-w-[620px] text-[14px] leading-snug text-ink-3">{spiega}</p>
      {conta === 0 ? <p className="mt-4 border-t border-line pt-4 text-[14px] text-ink-3">{vuoto}</p> : <ul className="mt-4 border-t border-line"><AnimatePresence initial={false}>{children}</AnimatePresence></ul>}
    </section>
  );
}

/** Riga di caso: chi è (si apre la scheda), cosa succede, e a destra l'unica decisione da prendere. */
function Riga({ persona, apri, aperta, testo, sotto, alta, children }: { persona: Persona | null; apri?: (id: string) => void; aperta?: string | null; testo: React.ReactNode; sotto?: React.ReactNode; alta?: boolean; children?: React.ReactNode }) {
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-8 gap-y-3 overflow-hidden border-b border-line py-4", persona && aperta === persona.id && "bg-calm/60")}>
      <div className="min-w-0">
        {persona ? (
          <button onClick={() => apri?.(persona.id)} className="text-left">
            <span className="flex items-center gap-2 text-[15px] font-medium hover:underline">{alta && <span className="size-1.5 rounded-full bg-persona" aria-label="priorità alta" />}{persona.name}</span>
            {persona.sub && <span className="block text-[12.5px] text-ink-3">{persona.sub}</span>}
          </button>
        ) : <span className="text-[15px] font-medium">Persona non indicata</span>}
        <p className="mt-1.5 max-w-[560px] text-[14px] leading-snug text-ink-2">{testo}</p>
        {sotto}
      </div>
      <div className="flex min-w-0 flex-col items-end">{children}</div>
    </motion.li>
  );
}

function Iniziali({ nome, grande = false }: { nome: string; grande?: boolean }) {
  const ini = nome.split(" ").map((x) => x[0]).slice(0, 2).join("");
  return <span className={cn("grid shrink-0 place-items-center rounded-full bg-persona-soft font-semibold text-persona-text", grande ? "size-9 text-[13px]" : "size-7 text-[11px]")} aria-hidden>{ini}</span>;
}

function RigaAffido({ c, apri, aperta, onDone }: { c: CasiEnte["daAffidare"][number]; apri: (id: string) => void; aperta: string | null; onDone: () => void }) {
  const [altri, setAltri] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const p = c.proposta;
  const affida = async (volunteerId?: string) => {
    setBusy(volunteerId ?? "proposta");
    setErrore(null);
    try {
      await api(`/casi/${c.id}/affida`, { json: volunteerId ? { volunteerId } : {} });
      onDone();
    } catch (e) {
      setErrore((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <Riga persona={c.persona} apri={apri} aperta={aperta} testo={c.motivo} sotto={p?.bisogni.length ? <p className="mt-1.5 text-[12.5px] text-ink-3">Per lei serve: {p.bisogni.join(", ")}.</p> : undefined}>
      {p?.scelto ? (
        <div className="w-[340px] max-w-full">
          <p className="text-[12.5px] text-ink-3">Aida propone</p>
          <div className="mt-1 flex items-start gap-3">
            <Iniziali nome={p.scelto.name} grande />
            <div className="min-w-0">
              <p className="text-[15px] font-medium">{p.scelto.name}</p>
              <p className="text-[12.5px] leading-snug text-ink-2">{p.scelto.reasons.join(" · ")}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" disabled={busy !== null} onClick={() => affida()}>{busy === "proposta" && <Loader2 className="animate-spin" />}Affida a {p.scelto.name.split(" ")[0]}</Button>
            {p.alternative.length > 0 && (
              <button onClick={() => setAltri((a) => !a)} aria-expanded={altri} className="inline-flex h-8 items-center gap-1 rounded-sm px-2 text-[13px] font-medium text-ink-2 hover:bg-sunken hover:text-ink">
                Altri volontari<ChevronDown className={cn("size-3.5 transition-transform", altri && "rotate-180")} />
              </button>
            )}
          </div>
          <AnimatePresence initial={false}>
            {altri && (
              <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="mt-2 overflow-hidden">
                {p.alternative.map((a) => (
                  <li key={a.id}>
                    <button disabled={busy !== null} onClick={() => affida(a.id)} className="flex w-full items-start gap-3 rounded-control px-2 py-2 text-left hover:bg-sunken disabled:opacity-50">
                      <Iniziali nome={a.name} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-[13.5px] font-medium">{a.name}{busy === a.id && <Loader2 className="size-3.5 animate-spin" />}</span>
                        <span className="block text-[12px] leading-snug text-ink-3">{a.reasons.join(" · ")}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
          {errore && <p role="alert" className="mt-2 text-[13px] text-crit">{errore}</p>}
        </div>
      ) : (
        <p className="w-[300px] text-right text-[13.5px] text-persona-text">Nessun volontario libero adesso: Aida riprova appena uno si libera.</p>
      )}
    </Riga>
  );
}

function RigaRivedi({ c, apri, aperta, onDone }: { c: CasiEnte["daRivedere"][number]; apri: (id: string) => void; aperta: string | null; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const decidi = async (decision: "approve" | "reject") => {
    setBusy(true);
    setErrore(null);
    try {
      await api(`/facts/${c.id}`, { json: { decision } });
      onDone();
    } catch (e) {
      setErrore((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Riga persona={c.persona} apri={apri} aperta={aperta} alta={c.alta} testo={maiuscola(c.titolo)} sotto={c.dettaglio ? <p className={cn("mt-1 max-w-[560px] text-[13.5px] leading-snug text-ink-3", c.tipo === "fatto" && "italic")}>{c.tipo === "fatto" ? `«${c.dettaglio}»` : c.dettaglio}</p> : undefined}>
      {c.tipo === "fatto" ? (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => decidi("approve")}>Conferma</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decidi("reject")}>Scarta</Button>
        </div>
      ) : (
        <Chiudi id={c.id} onDone={onDone} etichetta="Segna come risolto" />
      )}
      {errore && <p role="alert" className="mt-2 text-[13px] text-crit">{errore}</p>}
    </Riga>
  );
}

function RigaParticolare({ c, apri, aperta, onDone }: { c: CasiEnte["particolari"][number]; apri: (id: string) => void; aperta: string | null; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const cerca = async () => {
    setBusy(true);
    setErrore(null);
    try {
      await api("/casi", { json: { citizenId: c.persona.id } });
      onDone();
    } catch (e) {
      setErrore((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Riga persona={c.persona} apri={apri} aperta={aperta} testo={c.motivo}>
      <Button size="sm" variant="secondary" disabled={busy} onClick={cerca}>{busy && <Loader2 className="animate-spin" />}Cerca un volontario</Button>
      {errore && <p role="alert" className="mt-2 text-[13px] text-crit">{errore}</p>}
    </Riga>
  );
}

/** Chiusura con esito: una riga di testo che resta nel registro. */
function Chiudi({ id, onDone, etichetta }: { id: string; onDone: () => void; etichetta: string }) {
  const [aperto, setAperto] = useState(false);
  const [esito, setEsito] = useState("");
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const invia = async () => {
    setBusy(true);
    setErrore(null);
    try {
      await api(`/casi/${id}/chiudi`, { json: { esito: esito.trim() } });
      onDone();
    } catch (e) {
      setErrore((e as Error).message);
      setBusy(false);
    }
  };
  if (!aperto) return <Button size="sm" variant="secondary" onClick={() => setAperto(true)}>{etichetta}</Button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (esito.trim().length >= 3) void invia(); }} className="flex w-[340px] max-w-full flex-col items-end gap-2">
      <input autoFocus value={esito} onChange={(e) => setEsito(e.target.value)} placeholder="Com'è andata? (resta nel registro)" className="h-9 w-full rounded-control bg-sunken px-3 text-[13.5px] outline-none focus:ring-2 focus:ring-thread" />
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setAperto(false)}>Annulla</Button>
        <Button type="submit" size="sm" disabled={busy || esito.trim().length < 3}>{busy && <Loader2 className="animate-spin" />}Chiudi il caso</Button>
      </div>
      {errore && <p role="alert" className="text-[13px] text-crit">{errore}</p>}
    </form>
  );
}

// ───────────── Associazione ─────────────
const TIPO_RICHIESTA: Record<string, string> = { accompagnamento: "Accompagnamento", organizzativo: "Aiuto organizzativo", informazioni: "Informazioni", contatto_referente: "Parlare con il referente" };

function VistaRete({ d, reload }: { d: CasiRete; reload: () => void }) {
  return (
    <>
      <section className="mt-9 max-w-[860px]">
        <h2 className="font-display text-[36px] font-semibold leading-[1.14] tracking-[-0.035em]">
          I vostri volontari seguono <Cifra value={d.affidati.length} className="text-persona-text" /> {d.affidati.length === 1 ? "persona" : "persone"} che Aida non riusciva a raggiungere.
        </h2>
        <p className="mt-3 max-w-[640px] text-[16px] leading-relaxed text-ink-2">Vedete solo nome, quartiere e motivo del caso: niente dati clinici. Quando una persona è raggiunta, chiudete il caso con l&apos;esito e Aida riprende da lì.</p>
      </section>

      <Sezione titolo="Affidati ai vostri volontari" conta={d.affidati.length} spiega="Scelti da Aida per quartiere, lingua, disponibilità e carico, confermati dall'ente." vuoto="Nessun caso affidato in questo momento.">
        {d.affidati.map((c) => (
          <Riga key={c.id} persona={c.persona} testo={<>{c.motivo} <span className="text-ink-3">· con <b className="font-medium text-ink-2">{c.volontario}</b>, {da(c.dal)}</span></>} sotto={c.perche.length ? <p className="mt-1 text-[12.5px] text-ink-3">Perché {c.volontario.split(" ")[0]}: {c.perche.join(" · ").toLowerCase()}</p> : undefined}>
            <Chiudi id={c.id} onDone={reload} etichetta="Persona raggiunta" />
          </Riga>
        ))}
      </Sezione>

      <Sezione titolo="Richieste dall'app" conta={d.richieste.length} spiega="Arrivano da chi usa Aida Personal o dalle telefonate, con il consenso della persona." vuoto="Nessuna richiesta aperta.">
        {d.richieste.map((r) => <RigaRichiesta key={r.id} r={r} onDone={reload} />)}
      </Sezione>

      <EventiAssociazione />

      <section className="mt-14">
        <h2 className="font-display text-[21px] font-semibold tracking-[-0.02em]">Volontari</h2>
        <ul className="mt-4 border-t border-line">
          {d.volontari.map((v) => (
            <li key={v.id} className="grid grid-cols-[minmax(0,1fr)_200px] items-center gap-6 border-b border-line py-3">
              <div className="flex min-w-0 items-center gap-3"><Iniziali nome={v.name} /><span className="min-w-0"><span className="block text-[14.5px] font-medium">{v.name}</span><span className="block truncate text-[12.5px] text-ink-3">{v.districts.join(", ")}</span></span></div>
              <div>
                <span className="flex h-1 overflow-hidden rounded-full bg-line"><span className="bg-persona" style={{ width: `${(v.load / v.capacity) * 100}%` }} /></span>
                <span className="mt-1 block text-right text-[12px] text-ink-3">{v.load} di {v.capacity} casi</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

interface EventoRete { id: string; title: string; status: string; participation: string; label: string; place: string; capacity: number | null; registered: number; contacts: { name: string; phone: string | null }[] }

/** Gli eventi organizzati dall'associazione: iscritti e, per chi ha acconsentito, il recapito per ricontattarli. */
function EventiAssociazione() {
  const { data, reload } = useApi<{ mode: string; events?: EventoRete[] }>("/associations/dashboard");
  useLiveRefresh(reload, (e) => e.type.startsWith("prevention_event") || e.type.startsWith("appointment"));
  const eventi = data?.mode === "association" ? data.events ?? [] : [];
  return (
    <Sezione titolo="I vostri eventi" conta={eventi.length} spiega="Iscritti agli eventi che organizzate. Il numero completo compare solo per chi ha chiesto di essere ricontattato." vuoto={data ? "Nessun evento in programma. Li create da Eventi." : "Carico gli eventi…"}>
      {eventi.map((e) => (
        <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-8 border-b border-line py-4">
          <div className="min-w-0">
            <p className="text-[15px] font-medium">{e.title}{e.status === "draft" && <span className="ml-2 text-[12px] font-normal text-ink-3">bozza</span>}</p>
            <p className="text-[12.5px] text-ink-3">{maiuscola(e.label)} · {e.place}</p>
            {e.contacts.length > 0 && <p className="mt-1.5 text-[13px] leading-snug text-ink-2">Contatti condivisi: {e.contacts.map((c) => `${c.name}${c.phone ? ` (${c.phone})` : ""}`).join(", ")}</p>}
          </div>
          <p className="text-[13.5px] text-ink-2 tabular">{e.participation === "libero" ? "Accesso libero" : `${e.registered}${e.capacity ? ` di ${e.capacity}` : ""} iscritti`}</p>
        </li>
      ))}
    </Sezione>
  );
}

function RigaRichiesta({ r, onDone }: { r: CasiRete["richieste"][number]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const update = async (status: "presa_in_carico" | "completata") => {
    setBusy(true);
    setErrore(null);
    try {
      await api(`/support-requests/${r.id}`, { method: "PATCH", json: { status, ...(status === "presa_in_carico" ? { assignedTo: "Volontaria di turno" } : {}) } });
      onDone();
    } catch (e) {
      setErrore((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Riga persona={r.chi ? { id: r.id, name: r.chi, sub: TIPO_RICHIESTA[r.kind] ?? r.kind } : null} testo={r.messaggio} sotto={<p className="mt-1 text-[12.5px] text-ink-3">{fmtAgo(r.dal)}{r.stato === "presa_in_carico" ? ` · presa in carico${r.assegnata ? ` da ${r.assegnata}` : ""}` : ""}</p>}>
      <div className="flex gap-2">
        {r.stato === "nuova" && <Button size="sm" disabled={busy} onClick={() => update("presa_in_carico")}>{busy && <Loader2 className="animate-spin" />}Prendi in carico</Button>}
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => update("completata")}>Completata</Button>
      </div>
      {errore && <p role="alert" className="mt-2 text-[13px] text-crit">{errore}</p>}
    </Riga>
  );
}

export default function CasiPage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
