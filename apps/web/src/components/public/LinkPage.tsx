"use client";
import { CalendarPlus, Check, Loader2, MapPin, Phone } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { AidaLogo } from "@/components/brand/Logo";

interface View {
  kind: "invitee" | "delegate";
  name: string;
  delegateName: string | null;
  program: string;
  status: string;
  appointment: { startsAt: string; day: string; time: string; site: string; address: string };
  canConfirm: boolean;
  canReschedule: boolean;
  helpPhone: string;
  bring: string;
}
type Slot = { slotId: string; day: string; time: string; site: string; address: string; saturday: boolean };

/** Pagina del link SMS: per chi ha poca dimestichezza col digitale. Testo grande, una sola azione principale, nessun login. */
export function LinkPage({ code, kind }: { code: string; kind: "invitee" | "delegate" }) {
  const k = kind === "delegate" ? "d" : "c";
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState<"view" | "choose" | "done">("view");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [doneText, setDoneText] = useState("");
  const reduce = useReducedMotion();

  useEffect(() => {
    fetch(`/api/v1/public/links/${code}?k=${k}`).then(async (r) => {
      const d = await r.json();
      if (!r.ok) setErr(d.error?.message ?? "Link non valido.");
      else setV(d);
    });
  }, [code, k]);

  async function post(body: object) {
    setBusy(true);
    const r = await fetch(`/api/v1/public/links/${code}?k=${k}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) {
      setErr(d.error?.message ?? "Operazione non riuscita.");
      return null;
    }
    setV(d);
    return d as View;
  }
  async function loadSlots() {
    setStep("choose");
    const r = await fetch(`/api/v1/public/links/${code}?k=${k}&alternatives=1`);
    setSlots((await r.json()).items ?? []);
  }

  const ics = v ? `data:text/calendar;charset=utf-8,${encodeURIComponent(["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", `DTSTART:${v.appointment.startsAt.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`, `DTEND:${new Date(new Date(v.appointment.startsAt).getTime() + 20 * 60000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`, "SUMMARY:Appuntamento di prevenzione", `LOCATION:${v.appointment.site}\\, ${v.appointment.address.replace(/,/g, "\\,")}`, "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:Promemoria", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n"))}` : "#";

  return (
    <main className="min-h-dvh bg-white text-[#102927]">
      <div className="mx-auto max-w-lg px-5 pb-16 pt-6 text-[19px] leading-[1.5]">
        <div className="flex items-center justify-between">
          <AidaLogo height={28} />
          <span className="text-[15px] text-[#435855]">ASL Demo</span>
        </div>
        {err && <p className="mt-10 rounded-2xl bg-[#F8E3E0] p-5 text-[19px]">{err} Se ha bisogno, chiami il <a className="font-semibold underline" href="tel:+390000000001">numero del centro</a>.</p>}
        {!v && !err && <div className="mt-10 space-y-4"><div className="skeleton h-10" /><div className="skeleton h-40" /></div>}
        {v && step !== "done" && (
          <>
            <h1 className="mt-10 text-[28px] font-semibold leading-tight tracking-[-0.02em]">
              {v.kind === "delegate" ? `Appuntamento di ${v.name}` : `Buongiorno ${v.name}, ecco il suo appuntamento`}
            </h1>
            {v.kind === "delegate" && <p className="mt-2 text-[#435855]">{v.name} l'ha indicata come persona di aiuto. Il consenso dato a voce è registrato.</p>}
            <div className="mt-6 rounded-3xl border-2 border-[#214E4B] p-6">
              <p className="text-[17px] text-[#435855]">{v.program}, gratuito</p>
              <p className="mt-2 text-[26px] font-semibold leading-tight first-letter:uppercase">{v.appointment.day}</p>
              <p className="text-[26px] font-semibold">ore {v.appointment.time}</p>
              <p className="mt-4 flex gap-2"><MapPin className="mt-1 size-5 shrink-0" /><span><b className="font-semibold">{v.appointment.site}</b><br />{v.appointment.address}</span></p>
              <p className="mt-4 text-[17px] text-[#435855]">Porti: {v.bring}</p>
              {["confirmed", "rescheduled"].includes(v.status) && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#E1F1E8] px-4 py-1.5 text-[17px] font-semibold text-[#2C7A5B]"><Check className="size-5" />Confermato</p>}
            </div>

            {step === "view" && (
              <div className="mt-6 space-y-3">
                {v.canConfirm && <button disabled={busy} onClick={async () => { const r = await post({ action: "confirm" }); if (r) { setDoneText("Appuntamento confermato. Riceverà un promemoria il giorno prima."); setStep("done"); } }} className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-[#214E4B] text-[21px] font-semibold text-white active:scale-[0.99]">{busy ? <Loader2 className="size-6 animate-spin" /> : <Check className="size-6" />}Confermo</button>}
                {v.canReschedule && <button onClick={loadSlots} className="h-16 w-full rounded-2xl border-2 border-[#214E4B] text-[21px] font-semibold text-[#214E4B]">Cambio data</button>}
                <a href={ics} download="appuntamento.ics" className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#EEF6F1] text-[18px] font-medium text-[#214E4B]"><CalendarPlus className="size-5" />Aggiungi al calendario</a>
              </div>
            )}
            {step === "choose" && (
              <div className="mt-6">
                <h2 className="text-[22px] font-semibold">Scelga una nuova data</h2>
                {!slots && <div className="mt-4 space-y-3"><div className="skeleton h-20" /><div className="skeleton h-20" /></div>}
                <ul className="mt-4 space-y-3">
                  {slots?.map((s) => (
                    <li key={s.slotId}>
                      <button disabled={busy} onClick={async () => { const r = await post({ action: "reschedule", slotId: s.slotId }); if (r) { setDoneText(`Nuova data: ${s.day} ore ${s.time}, ${s.site}.`); setStep("done"); } }} className="w-full rounded-2xl border-2 border-[#CBD6CE] p-5 text-left active:border-[#214E4B]">
                        <span className="block text-[21px] font-semibold first-letter:uppercase">{s.day}, ore {s.time}</span>
                        <span className="block text-[17px] text-[#435855]">{s.site}{s.saturday ? " · sabato" : ""}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button onClick={() => setStep("view")} className="mt-4 text-[18px] font-medium text-[#214E4B] underline">Torna indietro</button>
              </div>
            )}
          </>
        )}
        {v && step === "done" && (
          <motion.div initial={reduce ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="mt-14 text-center">
            <motion.span initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 18 }} className="mx-auto grid size-20 place-items-center rounded-full bg-[#214E4B] text-white"><Check className="size-10" /></motion.span>
            <h1 className="mt-6 text-[28px] font-semibold">Fatto</h1>
            <p className="mt-2">{doneText}</p>
            <a href={ics} download="appuntamento.ics" className="mt-6 inline-flex h-14 items-center gap-2 rounded-2xl bg-[#EEF6F1] px-6 text-[18px] font-medium text-[#214E4B]"><CalendarPlus className="size-5" />Aggiungi al calendario</a>
          </motion.div>
        )}
        <div className="mt-12 rounded-2xl bg-[#F5F7F2] p-5 text-[17px]">
          <p className="font-semibold">Preferisce parlare con qualcuno?</p>
          <a href="tel:+390000000001" className="mt-1 inline-flex items-center gap-2 text-[19px] font-semibold text-[#214E4B]"><Phone className="size-5" />Chiami il Centro Screening</a>
          <p className="mt-3 text-[15px] text-[#435855]">Per domande sulla salute si rivolga al suo medico. In caso di emergenza chiami il 112.</p>
        </div>
        <p className="mt-6 text-center text-[13px] text-[#73847F]">Prototipo dimostrativo con dati sintetici. Nessuna richiesta di dati personali in questa pagina.</p>
      </div>
    </main>
  );
}
