"use client";
import { Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { FiloAttesa } from "@/components/aida/Filo";
import { D, E } from "@/components/aida/motion";
import { Segmenti } from "@/components/control/Segmenti";
import { Pagina } from "@/components/control/Shell";
import { Button } from "@/components/ui/Button";
import { api, useApi } from "@/lib/api";
import { fmtAgo } from "@/lib/format";
import { useLiveRefresh } from "@/lib/live";
import { cn } from "@/lib/utils";

type Req = { id: string; kind: string; message?: string; status: string; createdAt: string; assignedTo?: string | null; response?: string | null; createdVia: string; name: string; appointment: { label: string; site: string } | string | null; association?: string };
interface AssocView {
  mode: "association";
  association: { name: string; description: string };
  members: { citizenId: string; name: string; phone: string | null; district: string; sharedScopes: string[]; nextAppointment: { label: string; site: string } | null }[];
  requests: Req[];
  events: { id: string; title: string; kind: string; status: string; participation: string; label: string; place: string; capacity: number | null; registered: number; contacts: { name: string; phone: string | null }[] }[];
}
interface InstView { mode: "institution"; associations: { id: string; name: string; description: string; referent_name: string; phone: string; hours: string; linked: number }[]; requests: Req[] }

const KIND: Record<string, string> = { accompagnamento: "un accompagnamento", organizzativo: "aiuto con una prenotazione", informazioni: "informazioni", contatto_referente: "di essere ricontattata" };
const STATO: Record<string, string> = { nuova: "nuova", presa_in_carico: "presa in carico", completata: "completata", annullata: "annullata" };
const VIA: Record<string, string> = { app: "dall'app", voce: "durante una telefonata di Aida", operatore: "tramite un operatore", delegato: "da un delegato, nell'app" };
const AMBITO: Record<string, string> = { contatti: "nome e recapito", richieste_supporto: "richieste", appuntamenti: "date degli appuntamenti" };
const frase = (r: Req) => `${r.name} chiede ${KIND[r.kind] ?? r.kind}`;

export default function Rete() {
  const { data, reload } = useApi<AssocView | InstView>("/associations/dashboard");
  useLiveRefresh(reload, (e) => e.type.startsWith("support") || e.type.startsWith("association") || e.type.startsWith("prevention_event") || e.type.startsWith("appointment"));
  if (!data) return <Pagina title="Rete"><FiloAttesa righe={5} /></Pagina>;
  return data.mode === "institution" ? <Ente data={data} /> : <Associazione data={data} reload={() => reload(true)} />;
}

function Punto({ stato }: { stato: string }) {
  return <span className={cn("size-2 shrink-0 rounded-full", stato === "nuova" ? "bg-persona" : stato === "presa_in_carico" ? "bg-thread" : "bg-line-strong")} aria-hidden />;
}

function Ente({ data }: { data: InstView }) {
  return (
    <Pagina title="Rete">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section>
          {data.associations.map((a) => (
            <div key={a.id}>
              <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">{a.name}</h2>
              <p className="mt-2 max-w-md text-[14.5px] leading-relaxed text-ink-2">{a.description}</p>
              <dl className="mt-5 space-y-2 text-[14px]">
                <div className="flex gap-4"><dt className="w-36 text-ink-3">Referente</dt><dd>{a.referent_name}</dd></div>
                <div className="flex gap-4"><dt className="w-36 text-ink-3">Persone collegate</dt><dd className="tabular">{a.linked}</dd></div>
                <div className="flex gap-4"><dt className="w-36 text-ink-3">Telefono</dt><dd>{a.phone}</dd></div>
                <div className="flex gap-4"><dt className="w-36 text-ink-3">Orari</dt><dd>{a.hours}</dd></div>
              </dl>
            </div>
          ))}
          <p className="mt-8 max-w-md text-[12.5px] leading-relaxed text-ink-3">L&apos;ente vede le richieste legate ai propri cittadini per coordinare l&apos;accompagnamento. Le risposte le gestisce l&apos;associazione.</p>
        </section>
        <section>
          <h2 className="text-[15px] font-semibold">Richieste di aiuto <span className="ml-1 font-normal text-ink-3 tabular">{data.requests.length}</span></h2>
          <ul className="mt-2 divide-y divide-line">
            {data.requests.length === 0 && <li className="py-4 text-[14px] text-ink-3">Nessuna richiesta finora.</li>}
            {data.requests.map((r) => (
              <li key={r.id} className="flex items-center gap-3.5 py-3">
                <Punto stato={r.status} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px]">{frase(r)}</p>
                  <p className="truncate text-[12.5px] text-ink-3">{r.association} · {VIA[r.createdVia]} · {fmtAgo(r.createdAt)}{typeof r.appointment === "string" ? ` · ${r.appointment}` : ""}</p>
                </div>
                <span className="text-[13px] text-ink-3">{STATO[r.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Pagina>
  );
}

function Associazione({ data, reload }: { data: AssocView; reload: () => void }) {
  const [tab, setTab] = useState<"richieste" | "persone" | "attivita">("richieste");
  const [sel, setSel] = useState<string | null>(null);
  const [testo, setTesto] = useState("");
  const [busy, setBusy] = useState(false);
  const aperta = data.requests.find((r) => r.id === sel) ?? data.requests[0] ?? null;
  const nuove = data.requests.filter((r) => r.status === "nuova").length;
  const update = async (status: string) => {
    if (!aperta) return;
    setSel(aperta.id);
    setBusy(true);
    try {
      await api(`/support-requests/${aperta.id}`, { method: "PATCH", json: { status, ...(testo.trim() ? { response: testo.trim() } : {}), ...(status === "presa_in_carico" ? { assignedTo: "Volontaria di turno" } : {}) } });
      setTesto("");
      reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pagina title={data.association.name}>
      <div className="-mt-3 border-b border-line">
        <Segmenti value={tab} onChange={setTab} options={[["richieste", "Richieste", nuove || undefined], ["persone", "Persone collegate", data.members.length], ["attivita", "Eventi", data.events.length || undefined]]} />
      </div>

      {tab === "richieste" && (
        data.requests.length === 0 ? (
          <p className="py-14 text-center text-[15px] text-ink-3">Nessuna richiesta. Arrivano qui dall&apos;app, dalle telefonate di Aida e dagli operatori.</p>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <ul>
              {data.requests.map((r) => (
                <li key={r.id}>
                  <button onClick={() => setSel(r.id)} className={cn("flex w-full items-center gap-3.5 rounded-control border-b border-line px-3 py-3.5 text-left transition-colors", aperta?.id === r.id ? "bg-calm" : "hover:bg-surface")}>
                    <Punto stato={r.status} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[14.5px]", r.status === "nuova" && "font-semibold")}>{frase(r)}</span>
                      <span className="block truncate text-[12.5px] text-ink-3">{fmtAgo(r.createdAt)} · {STATO[r.status]}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <AnimatePresence mode="wait">
              {aperta && (
                <motion.article key={aperta.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: D.breve, ease: E.arrivo }} className="rounded-sheet bg-surface p-7 shadow-xs">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-full bg-persona-soft text-[14px] font-semibold text-persona-text">{aperta.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
                    <div>
                      <h2 className="font-display text-[20px] font-semibold leading-tight tracking-[-0.02em]">{frase(aperta)}</h2>
                      <p className="text-[12.5px] text-ink-3">Inviata {VIA[aperta.createdVia]} · {fmtAgo(aperta.createdAt)}{aperta.assignedTo ? ` · seguita da ${aperta.assignedTo}` : ""}</p>
                    </div>
                  </div>
                  {aperta.message && <p className="mt-5 text-[16px] leading-relaxed">«{aperta.message}»</p>}
                  {aperta.appointment && typeof aperta.appointment !== "string" && (
                    <p className="mt-4 text-[14.5px] text-ink-2">Appuntamento: <span className="font-medium text-ink">{aperta.appointment.label}</span>, {aperta.appointment.site}</p>
                  )}
                  {aperta.response && <p className="mt-4 text-[14px] text-ink-2">Risposta inviata: {aperta.response}</p>}
                  {["nuova", "presa_in_carico"].includes(aperta.status) ? (
                    <div className="mt-6">
                      <textarea value={testo} onChange={(e) => setTesto(e.target.value)} rows={2} placeholder="Risposta per la persona (facoltativa)" className="w-full resize-none rounded-control bg-sunken px-4 py-3 text-[14.5px] outline-none focus:ring-2 focus:ring-thread" />
                      <div className="mt-3 flex gap-2">
                        {aperta.status === "nuova" && <Button size="lg" disabled={busy} onClick={() => update("presa_in_carico")}>{busy && <Loader2 className="animate-spin" />}Prendi in carico</Button>}
                        <Button size="lg" variant="secondary" disabled={busy} onClick={() => update("completata")}>Segna completata</Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-6 text-[13.5px] text-ok">Richiesta {STATO[aperta.status]}.</p>
                  )}
                </motion.article>
              )}
            </AnimatePresence>
          </div>
        )
      )}

      {tab === "persone" && (
        <ul className="mt-2">
          {data.members.map((m) => (
            <li key={m.citizenId} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-5 border-b border-line px-1 py-3.5">
              <div className="min-w-0"><p className="truncate text-[15px] font-medium">{m.name}</p><p className="text-[12.5px] text-ink-3">{m.district}{m.phone ? ` · ${m.phone}` : ""}</p></div>
              <p className="truncate text-[13.5px] text-ink-2">{m.nextAppointment ? `${m.nextAppointment.label}, ${m.nextAppointment.site}` : <span className="text-ink-3">{m.sharedScopes.includes("appuntamenti") ? "nessun appuntamento" : "appuntamenti non condivisi"}</span>}</p>
              <p className="truncate text-[12.5px] text-ink-3">condivide: {m.sharedScopes.map((s) => AMBITO[s] ?? s).join(", ")}</p>
            </li>
          ))}
        </ul>
      )}

      {tab === "attivita" && (
        <ul className="mt-2">
          {data.events.map((e) => (
            <li key={e.id} className="border-b border-line px-1 py-4">
              <div className="flex items-center gap-5">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">{e.title}{e.status === "draft" && <span className="ml-2 text-[12px] font-normal text-ink-3">bozza</span>}</p>
                  <p className="text-[12.5px] text-ink-3 first-letter:uppercase">{e.label} · {e.place}</p>
                </div>
                <p className="text-[13.5px] text-ink-2 tabular">{e.participation === "libero" ? "Accesso libero" : `${e.registered}${e.capacity ? ` di ${e.capacity}` : ""} iscritti`}</p>
              </div>
              {e.contacts.length > 0 && (
                <p className="mt-2 text-[12.5px] text-ink-2">Contatti condivisi: {e.contacts.map((c) => `${c.name}${c.phone ? ` (${c.phone})` : ""}`).join(", ")}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-10 max-w-xl text-[12.5px] leading-relaxed text-ink-3">Vedi solo le persone che hanno collegato l&apos;associazione, e solo ciò che hanno scelto di condividere. Degli iscritti agli eventi vedi il numero e, solo se l&apos;hanno scelto, nome e telefono. Nessun accesso ai documenti sanitari.</p>
    </Pagina>
  );
}
