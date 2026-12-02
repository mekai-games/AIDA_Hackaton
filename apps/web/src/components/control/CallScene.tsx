"use client";
import { ArrowLeft, Loader2, Mic, MicOff, PhoneOff, ShieldAlert, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { D, E, S } from "@/components/aida/motion";
import { PresenzaAida, type StatoAida } from "@/components/aida/PresenzaAida";
import { Button } from "@/components/ui/Button";
import { api, ApiError } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CallState {
  callId: string;
  invitationId: string;
  citizenName: string;
  phoneMasked: string;
  phoneType: string;
  state: string;
  mode: string;
  engine: string;
  engineNote: string | null;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  transcript: { speaker: "aida" | "persona" | "sistema"; text: string; at: string; functions?: string[]; guardian?: string; engine?: string }[];
  functions: { name: string; ok: boolean; message: string; agents: string[]; at: string; input?: Record<string, unknown>; data?: unknown }[];
  appointment: { label: string; status: string } | null;
  outcome: string | null;
  facts?: { field: string; value: string; quote: string; status: string; confidence: number }[];
}

const FN: Record<string, string> = {
  conferma_appuntamento: "conferma l'appuntamento",
  trova_date: "cerca altre date",
  sposta_appuntamento: "sposta l'appuntamento",
  registra_barriera: "registra il motivo",
  aggiungi_delegato: "aggiunge il delegato",
  segna_gia_fatto: "segna già fatto",
  richiedi_operatore: "chiede un operatore",
  richiedi_accompagnamento: "chiede un accompagnamento",
};
const MODULI: [string, string][] = [["voice", "Voice"], ["scheduling", "Scheduling"], ["guardian", "Guardian"], ["community", "Community"], ["insight", "Insight"], ["memory", "Memory"]];
const CAMPO: Record<string, string> = { fascia_oraria: "Fascia oraria", canale_preferito: "Canale preferito", lingua: "Lingua", esigenza_comunicazione: "Esigenza di comunicazione", delegato: "Delegato", barriera: "Barriera", recapito: "Recapito", domanda_clinica: "Domanda clinica" };
const VALORE: Record<string, string> = { dopo_18: "dopo le 18", mattina: "mattina", pomeriggio: "pomeriggio", sera: "sera" };

type SR = { start: () => void; stop: () => void; lang: string; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null };

/**
 * Modalità chiamata: la scheda diventa una scena dedicata alla telefonata, senza altro intorno.
 * La telefonata è simulata (nessun fornitore di telefonia); risposte di Aida e funzioni sono reali.
 */
export function CallScene({ invitationId, citizenName, mode, onBack, onChange }: { invitationId: string; citizenName: string; mode: "interattiva" | "copione"; onBack: () => void; onChange?: () => void }) {
  const [call, setCall] = useState<CallState | null>(null);
  const [busy, setBusy] = useState<"start" | "turn" | "end" | null>("start");
  const [error, setError] = useState<string | null>(null);
  const [needReason, setNeedReason] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [script, setScript] = useState<{ maria: string[]; rules: string[] } | null>(null);
  const [idx, setIdx] = useState(0);
  const [auto, setAuto] = useState(mode === "copione");
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [spoke, setSpoke] = useState(0);
  const now = useNow();
  const recog = useRef<SR | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const reduce = useReducedMotion();
  const first = citizenName.split(" ")[0];

  const say = useCallback(
    (t: string) => {
      setSpoke(Date.now());
      if (!speak || typeof window === "undefined" || !window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(t);
      u.lang = "it-IT";
      u.rate = 0.95;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    },
    [speak],
  );

  const start = useCallback(
    async (override?: string) => {
      setBusy("start");
      setError(null);
      try {
        const c = await api<CallState>(`/invitations/${invitationId}/call`, { json: { mode, ...(override ? { override } : {}) } });
        setCall(c);
        setNeedReason(null);
        setSpoke(Date.now());
        onChange?.();
      } catch (e) {
        const err = e as ApiError;
        if (err.code === "confirmation_required") setNeedReason(err.message);
        else setError(err.message);
      } finally {
        setBusy(null);
      }
    },
    [invitationId, mode, onChange],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<{ maria: string[]; rules: string[] }>("/calls/script").then(setScript).catch(() => {});
    // Avvio della telefonata all'apertura della scena: è l'azione richiesta dall'operatore.
    void start();
  }, [start]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [call?.transcript.length, busy, reduce]);

  // Se la scena si chiude a telefonata aperta (Indietro, altra persona, altra pagina), la telefonata si chiude anche sul server.
  const aperta = useRef<string | null>(null);
  useEffect(() => {
    aperta.current = call && call.state !== "conclusa" ? call.callId : null;
  }, [call]);
  useEffect(
    () => () => {
      const id = aperta.current;
      if (!id) return;
      void fetch(`/api/v1/calls/${id}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}", credentials: "same-origin", keepalive: true }).catch(() => {});
      window.speechSynthesis?.cancel();
    },
    [],
  );

  const turn = useCallback(
    async (line: string) => {
      if (!call || !line.trim()) return;
      setBusy("turn");
      setError(null);
      setCall((c) => (c ? { ...c, transcript: [...c.transcript, { speaker: "persona", text: line, at: new Date().toISOString() }] } : c));
      setText("");
      try {
        const c = await api<CallState>(`/calls/${call.callId}/turn`, { json: { text: line } });
        setCall(c);
        say(c.transcript.filter((t) => t.speaker === "aida").at(-1)?.text ?? "");
        onChange?.();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [call, onChange, say],
  );

  const end = useCallback(async () => {
    if (!call) return;
    setBusy("end");
    setAuto(false);
    try {
      setCall(await api<CallState>(`/calls/${call.callId}/end`, { method: "POST", json: {} }));
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [call, onChange]);

  // Copione dimostrativo: la battuta successiva parte quando Aida ha risposto, con una pausa naturale.
  useEffect(() => {
    if (!auto || !call || busy || call.state === "conclusa" || !script) return;
    const t = setTimeout(
      () => {
        if (idx >= script.maria.length) void end();
        else {
          setIdx((i) => i + 1);
          void turn(script.maria[idx]);
        }
      },
      idx >= script.maria.length ? 1500 : 1800,
    );
    return () => clearTimeout(t);
  }, [auto, call, busy, idx, script, end, turn]);

  function toggleMic() {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return setError("Il microfono non è disponibile in questo browser: scrivi la battuta.");
    if (listening) return recog.current?.stop();
    const r = new Ctor();
    r.lang = "it-IT";
    r.interimResults = false;
    r.onresult = (e) => void turn(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    recog.current = r;
    setListening(true);
    r.start();
  }

  const live = Boolean(call && call.state !== "conclusa");
  const speaking = live && now - spoke < 2600;
  const stato: StatoAida = !call ? "elaborazione" : !live ? "completamento" : busy === "turn" ? "elaborazione" : speaking ? "comunicazione" : "ascolto";
  const frase = !call ? "Sta chiamando" : !live ? "Chiamata conclusa" : busy === "turn" ? "Ci pensa" : speaking ? "Sta parlando" : "Ascolta";
  const durata = call ? (live ? Math.max(0, Math.round((now - new Date(call.startedAt).getTime()) / 1000)) : call.durationS) : 0;
  const attivi = new Set<string>(["voice", "guardian", ...(call?.functions.flatMap((f) => f.agents) ?? []), ...(call && !live ? ["memory"] : [])]);

  if (!call) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 px-10 text-center">
        <PresenzaAida state={needReason || error ? "riposo" : "elaborazione"} size={64} />
        {needReason ? (
          <div className="w-full max-w-sm">
            <p className="flex items-center justify-center gap-2 text-[14px] font-medium text-persona-text"><ShieldAlert className="size-4" />Guardian</p>
            <p className="mt-1 text-[14.5px] leading-snug">{needReason}</p>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivazione (resta nel registro)" className="mt-4 h-11 w-full rounded-control bg-surface px-3 text-[14px] shadow-xs outline-none focus:ring-2 focus:ring-thread" />
            <div className="mt-3 flex justify-center gap-2">
              <Button variant="ghost" onClick={onBack}>Annulla</Button>
              <Button disabled={reason.trim().length < 5} onClick={() => start(reason.trim())}>Chiama comunque</Button>
            </div>
          </div>
        ) : error ? (
          <div>
            <p className="text-[15px]">{error}</p>
            <Button variant="secondary" className="mt-4" onClick={onBack}>Torna alla scheda</Button>
          </div>
        ) : (
          <p className="font-display text-[20px] font-semibold tracking-[-0.02em]">Aida sta chiamando {first}…</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 px-7 pb-3 pt-6">
        <PresenzaAida state={stato} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[19px] font-semibold leading-tight tracking-[-0.02em]">{frase}</p>
          <p className="truncate text-[12.5px] text-ink-3 tabular">{call.citizenName} · {call.phoneType === "fisso" ? "telefono fisso" : "cellulare"} · {fmtDuration(durata)}</p>
        </div>
        <span className="text-[12px] text-ink-3" title="Nessun numero viene composto: tu interpreti la persona">telefonata simulata</span>
      </header>
      <FiloOnda attivo={speaking} ascolto={live && !speaking && busy !== "turn"} />

      {live ? (
        <>
          <div ref={list} className="flex-1 space-y-5 overflow-y-auto px-7 py-5" aria-live="polite">
            <AnimatePresence initial={false}>
              {call.transcript.filter((t) => t.speaker !== "sistema").map((t, i, all) => {
                const ultimo = i === all.length - 1 || (i === all.length - 2 && all[all.length - 1].speaker === "persona");
                return (
                  <motion.div key={`${i}-${t.at}`} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: ultimo ? 1 : 0.62, y: 0 }} transition={{ duration: D.media, ease: E.arrivo }}>
                    {t.speaker === "aida" ? (
                      <div className="max-w-[88%]">
                        <p className="text-[16px] leading-[1.5]">{t.text}</p>
                        {(t.functions?.length || t.guardian) && (
                          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-ink-3">
                            {t.guardian && <span className="text-persona-text">● Guardian: {t.guardian === "emergency" ? "indicato il 112" : t.guardian === "output_filtrato" ? "risposta filtrata" : "rimandata al medico"}</span>}
                            {t.functions?.map((f, k) => <span key={k}><span className="text-thread">●</span> {FN[f] ?? f}</span>)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="ml-auto w-fit max-w-[80%] rounded-sheet bg-calm px-4 py-2.5 text-[16px] leading-[1.45]">{t.text}</p>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          <div className="px-7 pb-2">
            <p className="flex flex-wrap items-center gap-x-1 text-[12px] text-ink-3" aria-label="Moduli attivi in questa chiamata">
              {MODULI.map(([k, l], i) => (
                <span key={k} className="inline-flex items-center gap-1">
                  {i > 0 && <span className={cn("h-px w-3", attivi.has(k) && attivi.has(MODULI[i - 1][0]) ? "bg-thread" : "bg-line")} />}
                  <span className={cn("transition-colors", attivi.has(k) ? "font-medium text-ink" : "text-ink-3/60")}>{l}</span>
                </span>
              ))}
            </p>
          </div>
          {call.engineNote && <p className="mx-7 mb-2 rounded-control bg-wait-soft px-3 py-2 text-[12.5px] text-wait">{call.engineNote}</p>}

          <div className="border-t border-line px-7 pb-5 pt-4">
            {call.mode === "copione" && script && idx < script.maria.length && (
              <p className="mb-2.5 flex items-center gap-2 text-[12.5px] text-ink-3">
                <span className="truncate">Copione · prossima battuta: «{script.maria[idx]}»</span>
                <button className="ml-auto shrink-0 font-medium text-accent hover:underline" onClick={() => setAuto((a) => !a)}>{auto ? "Pausa" : "Riprendi"}</button>
              </p>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void turn(text);
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} disabled={busy !== null} placeholder={`Rispondi come ${first}…`} className="h-12 min-w-0 flex-1 rounded-control bg-sunken px-4 text-[15px] outline-none focus:ring-2 focus:ring-thread" />
              <button type="button" onClick={toggleMic} className={cn("grid size-12 shrink-0 place-items-center rounded-control", listening ? "bg-persona text-teal-ink" : "bg-sunken text-ink-2 hover:text-ink")} aria-label={listening ? "Ferma il microfono" : "Parla al microfono"}>
                {listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
              </button>
              <Button type="submit" size="xl" className="h-12" disabled={busy !== null || !text.trim()}>{busy === "turn" ? <Loader2 className="animate-spin" /> : "Invia"}</Button>
            </form>
            <div className="mt-3 flex flex-wrap items-center gap-1 text-[13px]">
              <button type="button" onClick={() => setSpeak((s) => !s)} className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-ink-3 hover:bg-calm hover:text-ink">{speak ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}{speak ? "Voce attiva" : "Leggi ad alta voce"}</button>
              {script && <button type="button" disabled={busy !== null} onClick={() => turn(script.rules[0])} className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-ink-3 hover:bg-calm hover:text-ink disabled:opacity-50"><ShieldAlert className="size-4" />Prova la regola di protezione</button>}
              <button type="button" disabled={busy !== null} onClick={end} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 font-medium text-crit hover:bg-crit-soft disabled:opacity-50">{busy === "end" ? <Loader2 className="size-4 animate-spin" /> : <PhoneOff className="size-4" />}Termina</button>
            </div>
            {error && <p className="mt-2 text-[13px] text-crit">{error}</p>}
          </div>
        </>
      ) : (
        <Riepilogo call={call} onBack={onBack} />
      )}
    </div>
  );
}

/** "Cosa è cambiato": tre righe leggibili alla fine della telefonata. */
function Riepilogo({ call, onBack }: { call: CallState; onBack: () => void }) {
  const ok = (n: string) => call.functions.filter((f) => f.name === n && f.ok);
  const righe: { testo: string; nota?: string; tono?: "persona" }[] = [];
  if (ok("sposta_appuntamento").length && call.appointment) righe.push({ testo: `Appuntamento spostato: ${call.appointment.label}` });
  else if (ok("conferma_appuntamento").length && call.appointment) righe.push({ testo: `Appuntamento confermato: ${call.appointment.label}` });
  if (ok("segna_gia_fatto").length) righe.push({ testo: "Esame già fatto altrove: posto liberato, nessun altro contatto" });
  for (const d of ok("aggiungi_delegato")) righe.push({ testo: `${String(d.input?.nome ?? "Un familiare")} è ora il delegato`, nota: "consenso dato a voce, registrato · SMS simulato inviato", tono: "persona" });
  if (ok("richiedi_accompagnamento").length) righe.push({ testo: "Richiesta di accompagnamento inoltrata all'associazione", tono: "persona" });
  if (ok("richiedi_operatore").length) righe.push({ testo: "Un operatore la richiamerà", tono: "persona" });
  const barriere = ok("registra_barriera");
  if (barriere.length) righe.push({ testo: `Motivo registrato: ${barriere.map((b) => String(b.input?.categoria ?? "").replace(/_/g, " ")).join(", ")}`, nota: barriere[0].input?.frase ? `«${String(barriere[0].input.frase)}»` : undefined });
  if (call.transcript.some((t) => t.guardian)) righe.push({ testo: "Una domanda clinica è stata rimandata al medico", nota: "risposta del Guardian, senza passare dal modello linguistico" });
  const fatti = call.facts ?? [];
  return (
    <div className="flex-1 overflow-y-auto px-7 pb-7 pt-4">
      <h3 className="font-display text-[22px] font-semibold tracking-[-0.02em]">Cosa è cambiato</h3>
      <p className="text-[13px] text-ink-3">{call.outcome === "risposto" ? "Ha risposto" : "Nessuna risposta"} · {fmtDuration(call.durationS)}</p>
      <ul className="mt-5 space-y-4">
        {righe.length === 0 && <li className="text-[15px] text-ink-2">Nessuna modifica: l&apos;invito resta com&apos;era.</li>}
        {righe.map((r, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...S.morbida, delay: 0.12 * i }} className="flex gap-3">
            <svg width="20" height="20" viewBox="0 0 20 20" className="mt-0.5 shrink-0" aria-hidden>
              <circle cx="10" cy="10" r="9" fill={r.tono === "persona" ? "var(--c-human-soft)" : "var(--c-calm)"} />
              <motion.path d="M6 10.3l2.7 2.7L14 7.5" fill="none" stroke={r.tono === "persona" ? "var(--c-human-text)" : "var(--c-accent)"} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: D.media, delay: 0.12 * i + 0.15 }} />
            </svg>
            <span>
              <span className="block text-[15.5px] leading-snug">{r.testo}</span>
              {r.nota && <span className="block text-[12.5px] text-ink-3">{r.nota}</span>}
            </span>
          </motion.li>
        ))}
      </ul>
      {fatti.length > 0 && (
        <div className="mt-7">
          <p className="text-[13px] font-semibold">Aida ha imparato</p>
          <ul className="mt-2 divide-y divide-line">
            {fatti.map((f, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[14.5px]">{CAMPO[f.field] ?? f.field}: <b className="font-medium">{VALORE[f.value] ?? f.value}</b></span>
                  <span className="block truncate text-[12.5px] italic text-ink-3">«{f.quote}»</span>
                </span>
                <span className={cn("shrink-0 text-[12.5px]", f.status === "applied" ? "text-ok" : "text-persona-text")}>{f.status === "applied" ? "applicato" : "da confermare"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button variant="secondary" size="lg" className="mt-8" onClick={onBack}><ArrowLeft />Torna alla scheda</Button>
    </div>
  );
}

/** Il filo come onda: vibra quando Aida parla, resta teso quando ascolta. Movimento indicativo, non audio reale. */
function FiloOnda({ attivo, ascolto }: { attivo: boolean; ascolto: boolean }) {
  const reduce = useReducedMotion();
  const W = 520;
  const path = (amp: number, phase: number) => {
    let d = `M0 12`;
    for (let x = 0; x <= W; x += 13) d += ` L${x} ${(12 + Math.sin(x / 21 + phase) * amp * (0.45 + 0.55 * Math.sin((x / W) * Math.PI))).toFixed(2)}`;
    return d;
  };
  return (
    <svg viewBox={`0 0 ${W} 24`} preserveAspectRatio="none" className="h-6 w-full px-7" aria-hidden>
      <motion.path
        fill="none"
        stroke={attivo ? "var(--c-thread)" : "var(--c-line-strong)"}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeDasharray={ascolto ? "2 6" : undefined}
        initial={false}
        animate={attivo && !reduce ? { d: [path(7, 0), path(9, 2.1), path(6, 4.2), path(7, 6.28)] } : { d: path(0, 0) }}
        transition={attivo && !reduce ? { duration: 1.3, repeat: Infinity, ease: "linear" } : { duration: 0.4 }}
      />
    </svg>
  );
}
