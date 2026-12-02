"use client";
import { Check, ChevronDown, Loader2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { FiloAttesa, FiloStato } from "@/components/aida/Filo";
import { D, E } from "@/components/aida/motion";
import { Tessera } from "@/components/aida/Tessera";
import { CallScene } from "@/components/control/CallScene";
import { Segmenti } from "@/components/control/Segmenti";
import { Button } from "@/components/ui/Button";
import { api, ApiError, useApi } from "@/lib/api";
import { fmtDateTime, fmtDayLong, fmtDuration, fmtPct, fmtTime } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

interface Panel {
  citizen: { id: string; name: string; firstName: string; age: number; district: string; landline: string | null; mobile: string | null; language: string; gp: string; pharmacy: string; referenceContact: { name: string; relation: string; phone: string } | null; addressStatus: string; demo: string | null };
  profile: { preferredChannel: string | null; preferredTimeBand: string | null; contactPreference: string; communicationNeeds: string[]; language: string; doNotContact: boolean; updatedSource: string } | null;
  invitations: { id: string; status: string; letterReturned: boolean; invitedAt: string; campaign: string }[];
  currentInvitationId: string | null;
  appointments: { id: string; title: string; status: string; startsAt: string; label: string; site: string; confirmedVia: string | null; rescheduledFrom: string | null }[];
  contacts: { id: string; channel: string; channelLabel: string; at: string; outcome: string; durationS: number | null; origin: string; transcript: { speaker: string; text: string }[] | null; simulated: boolean }[];
  facts: { id: string; field: string; value: string; quote: string; confidence: number; status: string; extractedBy: string; createdAt: string; source: string | null }[];
  barriers: { id: string; name: string; text: string | null; source: string; at: string }[];
  delegates: { id: string; name: string; phone: string; relation: string; scopes: string[]; status: string; createdVia: string; hasApp: boolean }[];
  association: { name: string; sharedScopes: string[] } | null;
  pathways: { id: string; title: string; assignedBy: string; steps: { title: string; status: string }[] }[];
  nextContact: { headline: string; reasons: string[]; status: string; notBefore: string | null; scores: { channel: string; label: string; score: number; attempts: number; responses: number; groupRate: number; available: boolean }[]; group: string };
}

const CAMPO: Record<string, string> = { fascia_oraria: "Fascia oraria", canale_preferito: "Canale preferito", lingua: "Lingua", esigenza_comunicazione: "Esigenza di comunicazione", delegato: "Delegato", barriera: "Barriera", recapito: "Recapito", domanda_clinica: "Domanda clinica" };
const FASCIA: Record<string, string> = { mattina: "mattina", pomeriggio: "pomeriggio", sera: "sera", dopo_18: "dopo le 18", indifferente: "indifferente" };
const ESITO: Record<string, string> = { consegnato: "consegnato", restituita: "tornata indietro", risposto: "ha risposto", nessuna_risposta: "nessuna risposta", segreteria: "segreteria", occupato: "occupato", in_corso: "in corso", letto: "aperto", numero_errato: "numero errato", bloccato: "bloccato dal Guardian" };
const AMBITO: Record<string, string> = { appuntamenti_vedere: "vede gli appuntamenti", appuntamenti_gestire: "li gestisce", supporto_richiedere: "chiede supporto", documenti: "vede i documenti", notifiche: "riceve le notifiche", contatti: "nome e recapito", richieste_supporto: "richieste di supporto", appuntamenti: "date degli appuntamenti" };

function frase(status: string, letterReturned: boolean, appt?: string) {
  return (
    {
      inviato: letterReturned ? "Invitata, mai raggiunta. La lettera è tornata indietro." : "Invitata, non ancora raggiunta.",
      raggiunta: "Raggiunta. Non ha ancora confermato.",
      confermato: `Ha confermato${appt ? `: ${appt}` : ""}.`,
      spostato: `Ha scelto una nuova data${appt ? `: ${appt}` : ""}.`,
      presentata: "Si è presentata all'appuntamento.",
      rifiutato: "Ha detto no. Aida non insiste.",
      gia_fatto: "Ha già fatto l'esame fuori dal programma.",
      irraggiungibile: "Non raggiunta dopo tutti i tentativi: serve una persona.",
      disdetto: "Ha disdetto l'appuntamento.",
    }[status] ?? ""
  );
}

export function PersonPanel({ citizenId, autoCall, onClose }: { citizenId: string; autoCall?: boolean; onClose: () => void }) {
  const { data, reload } = useApi<Panel>(`/citizens/${citizenId}`);
  useLiveRefresh(reload, (e) => e.citizenId === citizenId);
  const [tab, setTab] = useState<"storia" | "profilo" | "confermare">("storia");
  const [call, setCall] = useState<null | "interattiva" | "copione">(autoCall ? "interattiva" : null);
  const [why, setWhy] = useState(false);
  const [sms, setSms] = useState<{ state: "idle" | "busy" | "done"; msg?: string; needReason?: string }>({ state: "idle" });
  const [reason, setReason] = useState("");

  const inv = data ? data.invitations.find((i) => i.id === data.currentInvitationId) ?? data.invitations[0] : null;

  if (call && inv && data) {
    return (
      <div className="relative h-full bg-surface">
        <CallScene invitationId={inv.id} citizenName={data.citizen.name} mode={call} onBack={() => { setCall(null); void reload(true); }} onChange={() => reload(true)} />
      </div>
    );
  }
  if (!data) return <div className="p-8"><FiloAttesa righe={6} /></div>;

  const c = data.citizen;
  const appt = data.appointments.find((a) => !["cancelled", "completed"].includes(a.status)) ?? data.appointments[0];
  const pending = data.facts.filter((f) => f.status === "pending");
  const agire = ["contattare", "attendere", "operatore"].includes(data.nextContact.status);

  async function sendSms(override?: string) {
    if (!inv) return;
    setSms({ state: "busy" });
    try {
      const r = await api<{ sent: boolean; reason?: string; simulated?: boolean }>(`/invitations/${inv.id}/sms`, { json: override ? { override } : {} });
      setSms(r.sent ? { state: "done", msg: r.simulated ? "SMS simulato inviato" : "SMS inviato" } : { state: "idle", msg: r.reason });
      void reload(true);
    } catch (e) {
      const err = e as ApiError;
      setSms(err.code === "confirmation_required" ? { state: "idle", needReason: err.message } : { state: "idle", msg: err.message });
    }
  }
  async function decide(id: string, decision: "approve" | "reject") {
    await api(`/facts/${id}`, { json: { decision } });
    void reload(true);
  }

  return (
    <div className="flex h-full flex-col bg-surface">
      <header className="px-7 pt-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em]">{c.name}</h2>
            <p className="mt-0.5 text-[13.5px] text-ink-3">{c.age} anni · {c.district} · {c.mobile ? "cellulare" : "solo telefono fisso"}</p>
          </div>
          <button onClick={onClose} className="-mr-2 -mt-1 grid size-9 place-items-center rounded-control text-ink-3 hover:bg-calm hover:text-ink" aria-label="Chiudi la scheda"><X className="size-[18px]" /></button>
        </div>
        {inv && (
          <div className="mt-5 flex items-center gap-4">
            <FiloStato status={inv.status} width={132} />
            <p className="text-[14px] leading-snug text-ink-2">{frase(inv.status, inv.letterReturned, appt?.label)}</p>
          </div>
        )}
        {appt && (
          <div className="mt-5 flex items-center gap-4">
            <Tessera date={appt.startsAt} size={48} tone={["confirmed", "rescheduled", "completed"].includes(appt.status) ? "campo" : "quiete"} />
            <div className="min-w-0">
              <p className="text-[15px] font-medium capitalize-first">{fmtDayLong(appt.startsAt)}, {fmtTime(appt.startsAt)}</p>
              <p className="truncate text-[13px] text-ink-3">{appt.title} · {appt.site}{appt.rescheduledFrom ? ` · era ${fmtDateTime(appt.rescheduledFrom)}` : ""}</p>
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-7 pb-8">
        {inv && (
          <section className="mt-6 rounded-sheet bg-calm p-5">
            <p className="text-[12.5px] text-ink-3">Prossimo passo</p>
            <p className="mt-0.5 font-display text-[20px] font-semibold leading-snug tracking-[-0.02em]">{data.nextContact.headline}</p>
            <p className="mt-1.5 text-[13.5px] leading-snug text-ink-2">
              {data.nextContact.reasons[0]}{" "}
              {(data.nextContact.reasons.length > 1 || data.nextContact.scores.length > 0) && (
                <button onClick={() => setWhy((w) => !w)} className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline" aria-expanded={why}>
                  Perché<ChevronDown className={cn("size-3.5 transition-transform", why && "rotate-180")} />
                </button>
              )}
            </p>
            <AnimatePresence initial={false}>
              {why && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="overflow-hidden">
                  <ul className="mt-3 space-y-1.5 text-[13px] leading-snug text-ink-2">
                    {data.nextContact.reasons.slice(1).map((r, i) => <li key={i} className="flex gap-2"><span className="mt-[7px] h-px w-3 shrink-0 bg-thread" />{r}</li>)}
                  </ul>
                  {data.nextContact.scores.length > 0 && (
                    <table className="mt-3 w-full text-[12.5px]">
                      <thead className="text-left text-ink-3"><tr><th className="py-1 font-normal">Canale</th><th className="font-normal">Tentativi</th><th className="font-normal">Risposte</th><th className="font-normal">Gruppo</th><th className="text-right font-normal">Punteggio</th></tr></thead>
                      <tbody>
                        {data.nextContact.scores.map((s) => (
                          <tr key={s.channel} className={cn("border-t border-line", !s.available && "text-ink-3 line-through")}>
                            <td className="py-1.5">{s.label}</td><td className="tabular">{s.attempts}</td><td className="tabular">{s.responses}</td><td className="tabular">{fmtPct(s.groupRate)}</td><td className="text-right font-medium tabular">{s.score.toFixed(2).replace(".", ",")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <p className="mt-2 text-[11.5px] text-ink-3">punteggio = (risposte + 3 × tasso del gruppo) / (tentativi + 3) · nessun dato clinico</p>
                </motion.div>
              )}
            </AnimatePresence>
            {agire && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button size="lg" onClick={() => setCall("interattiva")}>Chiama ora</Button>
                {c.mobile && (
                  sms.state === "done" ? (
                    <span className="inline-flex h-11 items-center gap-1.5 px-2 text-[14px] font-medium text-ok"><Check className="size-4" />{sms.msg}</span>
                  ) : (
                    <Button size="lg" variant="secondary" disabled={sms.state === "busy"} onClick={() => sendSms()}>{sms.state === "busy" && <Loader2 className="animate-spin" />}Invia SMS</Button>
                  )
                )}
                {c.demo === "maria" && <button onClick={() => setCall("copione")} className="h-11 rounded-control px-3 text-[14px] font-medium text-accent hover:bg-surface/70">Copione demo</button>}
              </div>
            )}
            {sms.msg && sms.state !== "done" && <p className="mt-2 text-[13px] text-persona-text">{sms.msg}</p>}
            {sms.needReason && (
              <div className="mt-3">
                <p className="text-[13px] text-persona-text">{sms.needReason}</p>
                <div className="mt-2 flex gap-2">
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivazione (resta nel registro)" className="h-10 flex-1 rounded-control bg-surface px-3 text-[13.5px] outline-none focus:ring-2 focus:ring-thread" />
                  <Button disabled={reason.trim().length < 5} onClick={() => sendSms(reason.trim())}>Invia comunque</Button>
                </div>
              </div>
            )}
          </section>
        )}

        <div className="mt-6 border-b border-line">
          <Segmenti value={tab} onChange={setTab} options={[["storia", "Storia"], ["profilo", "Profilo"], ["confermare", "Da confermare", pending.length || undefined]]} />
        </div>

        {tab === "storia" && <Storia data={data} />}
        {tab === "profilo" && <Profilo data={data} />}
        {tab === "confermare" && (
          <div className="pt-2">
            {pending.length === 0 && <p className="py-6 text-[14px] text-ink-3">Niente da confermare. Qui arrivano i fatti delicati che Aida estrae dalle conversazioni.</p>}
            <ul className="divide-y divide-line">
              {pending.map((f) => (
                <li key={f.id} className="py-4">
                  <p className="text-[15px]">{CAMPO[f.field] ?? f.field}: <b className="font-semibold">{FASCIA[f.value] ?? f.value}</b></p>
                  <p className="mt-1 text-[13.5px] italic leading-snug text-ink-2">«{f.quote}»</p>
                  <p className="mt-0.5 text-[12px] text-ink-3">{f.source ?? "conversazione"} · confidenza {fmtPct(f.confidence)}</p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" onClick={() => decide(f.id, "approve")}><Check />Conferma</Button>
                    <Button size="sm" variant="ghost" onClick={() => decide(f.id, "reject")}>Scarta</Button>
                  </div>
                </li>
              ))}
            </ul>
            {data.facts.some((f) => f.status !== "pending") && (
              <>
                <p className="mt-4 text-[12.5px] text-ink-3">Già decisi</p>
                <ul className="mt-1 space-y-1.5 text-[13.5px] text-ink-2">
                  {data.facts.filter((f) => f.status !== "pending").map((f) => <li key={f.id}>{CAMPO[f.field] ?? f.field}: {FASCIA[f.value] ?? f.value} <span className="text-ink-3">· {f.status === "applied" ? "applicato" : "scartato"}</span></li>)}
                </ul>
              </>
            )}
          </div>
        )}
        <p className="mt-10 text-[12px] leading-relaxed text-ink-3">Nessun dato clinico entra nella scelta dei contatti. I documenti sanitari non sono visibili da questa scheda.</p>
      </div>
    </div>
  );
}

/** Una sola cronologia: contatti, e sotto ciascuno ciò che ha prodotto. Il filo verticale lega i passi. */
function Storia({ data }: { data: Panel }) {
  const [open, setOpen] = useState<string | null>(null);
  const near = (t: string, base: string, mins = 25) => Math.abs(new Date(t).getTime() - new Date(base).getTime()) < mins * 60000;
  if (data.contacts.length === 0) return <p className="py-6 text-[14px] text-ink-3">Nessun contatto finora.</p>;
  return (
    <ol className="relative pt-5">
      <span className="absolute bottom-2 left-[5px] top-7 w-px bg-line" aria-hidden />
      {data.contacts.map((e) => {
        const voce = e.channel === "voce" && e.outcome === "risposto";
        const effetti = voce
          ? [
              ...data.barriers.filter((b) => near(b.at, e.at)).map((b) => `motivo: ${b.name.toLowerCase()}${b.text ? ` · «${b.text}»` : ""}`),
              ...data.facts.filter((f) => near(f.createdAt, e.at)).map((f) => `${(CAMPO[f.field] ?? f.field).toLowerCase()}: ${FASCIA[f.value] ?? f.value}${f.status === "pending" ? " (da confermare)" : ""}`),
            ]
          : [];
        const hasT = Array.isArray(e.transcript) && e.transcript.filter((t) => t.speaker !== "sistema").length > 1;
        return (
          <li key={e.id} className="relative pb-5 pl-7">
            <span className={cn("absolute left-0 top-[5px] size-[11px] rounded-full border-2 border-surface", e.outcome === "risposto" ? "bg-accent" : e.outcome === "restituita" || e.outcome.startsWith("nessuna") ? "bg-line-strong" : "bg-thread")} aria-hidden />
            <p className="text-[14.5px]">
              <span className="font-medium">{e.channelLabel}</span> <span className="text-ink-2">· {ESITO[e.outcome] ?? e.outcome}{e.durationS ? ` · ${fmtDuration(e.durationS)}` : ""}</span>
            </p>
            <p className="text-[12.5px] text-ink-3">{fmtDateTime(e.at)}{e.simulated ? " · simulata" : e.origin === "synthetic" ? " · storico" : ""}</p>
            {effetti.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-[13px] text-ink-2">
                {effetti.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-[9px] h-px w-3 shrink-0 bg-thread" />{x}</li>)}
              </ul>
            )}
            {hasT && (
              <>
                <button onClick={() => setOpen(open === e.id ? null : e.id)} className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline" aria-expanded={open === e.id}>
                  Trascrizione<ChevronDown className={cn("size-3.5 transition-transform", open === e.id && "rotate-180")} />
                </button>
                <AnimatePresence initial={false}>
                  {open === e.id && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: D.media, ease: E.arrivo }} className="overflow-hidden">
                      <div className="mt-2 space-y-1.5 text-[13.5px] leading-snug">
                        {e.transcript!.filter((t) => t.speaker !== "sistema").map((t, i) => <p key={i}><span className={cn("font-medium", t.speaker === "aida" ? "text-accent" : "text-ink")}>{t.speaker === "aida" ? "Aida" : data.citizen.firstName}</span> <span className="text-ink-2">{t.text}</span></p>)}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function G({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line py-5 last:border-0">
      <h3 className="mb-2.5 text-[13px] font-semibold">{t}</h3>
      <dl className="space-y-1.5 text-[14px]">{children}</dl>
    </section>
  );
}
function R({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex gap-4"><dt className="w-36 shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 text-ink-2">{v}</dd></div>;
}

function Profilo({ data }: { data: Panel }) {
  const c = data.citizen;
  const p = data.profile;
  return (
    <div>
      <G t="Come contattarla">
        <R k="Telefono fisso" v={c.landline ?? "—"} />
        <R k="Cellulare" v={c.mobile ?? "—"} />
        <R k="Fascia preferita" v={p?.preferredTimeBand ? FASCIA[p.preferredTimeBand] : "non nota"} />
        <R k="Preferisce" v={{ telefono: "il telefono", testo: "i messaggi scritti", indifferente: "indifferente" }[p?.contactPreference ?? "indifferente"]} />
        <R k="Lingua" v={p?.language ?? c.language} />
        {p && p.communicationNeeds.length > 0 && <R k="Attenzioni" v={p.communicationNeeds.map((n) => n.replace(/_/g, " ")).join(", ")} />}
        {p?.doNotContact && <R k="Non contattare" v="ha chiesto di non essere contattata" />}
        <R k="Recapito postale" v={c.addressStatus === "non_recapitato" ? "non recapitato" : "valido"} />
      </G>
      <G t="Persone di fiducia">
        <R k="Riferimento" v={c.referenceContact ? `${c.referenceContact.name} (${c.referenceContact.relation})` : "—"} />
        {data.delegates.length === 0 && <R k="Delegati" v="nessuno" />}
        {data.delegates.map((d) => (
          <R key={d.id} k="Delegato" v={<><span className="font-medium text-ink">{d.name}</span> · {d.relation}{d.hasApp ? " · usa l'app" : ""}<span className="block text-[12.5px] text-ink-3">consenso {d.createdVia === "voce" ? "dato a voce, registrato" : `via ${d.createdVia}`} · {d.scopes.map((s) => AMBITO[s] ?? s).join(", ")}</span></>} />
        ))}
        <R k="Associazione" v={data.association ? <>{data.association.name}<span className="block text-[12.5px] text-ink-3">condivide: {data.association.sharedScopes.map((s) => AMBITO[s] ?? s).join(", ")}</span></> : "nessuna collegata"} />
      </G>
      <G t="Sul territorio">
        <R k="Medico" v={c.gp} />
        <R k="Farmacia" v={c.pharmacy} />
      </G>
      {data.pathways.map((pw) => (
        <G key={pw.id} t={`Percorso · ${pw.title}`}>
          <R k="Assegnato da" v={pw.assignedBy} />
          <R k="Passi" v={<span className="flex flex-wrap gap-x-2 gap-y-0.5">{pw.steps.map((s, i) => <span key={i} className={cn(s.status === "done" ? "text-ink" : s.status === "current" ? "font-medium text-accent" : "text-ink-3")}>{s.title}{i < pw.steps.length - 1 ? " ›" : ""}</span>)}</span>} />
        </G>
      ))}
      {data.appointments.length > 1 && (
        <G t="Tutti gli appuntamenti">
          {data.appointments.map((a) => <R key={a.id} k={{ pending: "In attesa", confirmed: "Confermato", rescheduled: "Spostato", cancelled: "Disdetto", completed: "Svolto" }[a.status] ?? a.status} v={`${a.label} · ${a.title}`} />)}
        </G>
      )}
    </div>
  );
}
