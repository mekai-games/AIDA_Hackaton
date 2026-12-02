import Link from "next/link";
import { ResetDemo } from "@/components/control/ResetDemo";
import { Pagina } from "@/components/control/Shell";
import { claimsFor, currentUser } from "@/server/auth";
import { claudeAvailable } from "@/server/claude";
import { withUser } from "@/server/db";
import { env } from "@/server/env";
import { PERMISSIONS } from "@/server/guardian";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { citizen: "cittadino", institutional_operator: "operatore dell'ente", association_operator: "operatore dell'associazione", authorized_delegate: "delegato", administrator: "amministratore", ai_service: "servizio AI" };

function Gruppo({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 first:mt-0">
      <h2 className="font-display text-[20px] font-semibold tracking-[-0.02em]">{titolo}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function Impostazioni() {
  const user = (await currentUser())!;
  const e = env();
  const staff = user.role !== "association_operator";
  const outbox = staff
    ? await withUser(claimsFor(user), (q) => q.all<{ id: string; to_label: string; body: string; status: string; created_at: string }>("select id, to_label, body, status, created_at from outbound_messages order by created_at desc limit 8"))
    : [];
  const collegamenti = [
    { nome: "Modello linguistico", ok: claudeAvailable(), si: `Usato per le telefonate, la memoria e l'analisi. Configurato solo sul server (${e.claude.model}).`, no: "Non configurato: Aida usa le risposte a regole." },
    { nome: "Telefonate", ok: e.channels.telephonyConfigured, si: "Attive solo verso i numeri ammessi.", no: "Nessun numero viene composto: la telefonata si svolge sullo schermo." },
    { nome: "SMS", ok: e.channels.telephonyConfigured, si: "Attivi solo verso i numeri ammessi.", no: "I messaggi non partono: restano nell'elenco qui sotto." },
    { nome: "Notifiche dell'app", ok: e.push.apnsConfigured, si: "Notifiche remote attive.", no: "L'app mostra solo notifiche locali, senza dati sanitari." },
    { nome: "Archivio dei dati", ok: true, si: "Database con regole di accesso per riga: ognuno legge solo ciò che gli spetta.", no: "" },
  ];
  const regole = [
    "Al massimo un contatto al giorno e tre a settimana per persona. Oltre, serve una motivazione scritta dell'operatore.",
    "Chi rifiuta, ha già fatto l'esame o chiede di non essere contattato non riceve altri contatti.",
    "Domande cliniche: Aida rimanda al medico di famiglia. Emergenze: indica il 112, senza passare dal modello linguistico.",
    "Uno spostamento vale solo su un posto libero, proposto nella stessa conversazione.",
    `Telefonate e SMS reali solo verso numeri ammessi (${e.channels.allowedNumbers.length} configurati).`,
    "I moduli di Aida non possono leggere i documenti sanitari.",
  ];
  return (
    <Pagina title="Impostazioni">
      <div className="max-w-3xl">
        <Gruppo titolo="Collegamenti">
          <ul className="divide-y divide-line">
            {collegamenti.map((c) => (
              <li key={c.nome} className="grid grid-cols-[minmax(0,1fr)_92px] items-start gap-6 py-3.5">
                <div><p className="text-[15px] font-medium">{c.nome}</p><p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-3">{c.ok ? c.si : c.no}</p></div>
                <p className="flex items-center justify-end gap-2 pt-0.5 text-[13.5px] text-ink-2"><span className={cn("size-2 rounded-full", c.ok ? "bg-ok" : "border-[1.5px] border-dashed border-line-strong")} />{c.ok ? "attivo" : "simulato"}</p>
              </li>
            ))}
          </ul>
          {staff && (
            <details className="group mt-3">
              <summary className="cursor-pointer list-none text-[14px] font-medium text-accent marker:hidden hover:underline">Ultimi SMS simulati <span className="font-normal text-ink-3">{outbox.length}</span></summary>
              <ul className="mt-3 space-y-3">
                {outbox.length === 0 && <li className="text-[13.5px] text-ink-3">Nessun SMS finora.</li>}
                {outbox.map((m) => <li key={m.id} className="text-[13.5px] leading-relaxed"><span className="font-medium">{m.to_label}</span><span className="block text-ink-2">{m.body}</span></li>)}
              </ul>
              <Link href="/gestionale-simulato" target="_blank" className="mt-3 inline-block text-[13.5px] font-medium text-accent hover:underline">Apri il gestionale simulato dell&apos;ente</Link>
            </details>
          )}
        </Gruppo>

        <Gruppo titolo="Regole di sicurezza">
          <ul className="divide-y divide-line">
            {regole.map((r) => <li key={r} className="py-3 text-[14.5px] leading-relaxed text-ink-2">{r}</li>)}
          </ul>
          <details className="group mt-3">
            <summary className="cursor-pointer list-none text-[14px] font-medium text-accent marker:hidden hover:underline">Chi può fare cosa <span className="font-normal text-ink-3">tu sei {ROLE[user.role]}</span></summary>
            <ul className="mt-3 divide-y divide-line">
              {PERMISSIONS.map((p) => (
                <li key={p.action} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 py-2.5 text-[13.5px]">
                  <span>{p.action}<span className="mt-0.5 block text-[12.5px] text-ink-3">{p.note}</span></span>
                  <span className="text-ink-2">{p.roles.map((r) => ROLE[r] ?? r).join(", ")}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">I permessi sono verificati sul server e nel database: cambiare un indirizzo nel browser non dà accesso ai dati di altri.</p>
          </details>
        </Gruppo>

        {staff && (
          <Gruppo titolo="Dati dimostrativi">
            <p className="text-[14.5px] leading-relaxed text-ink-2">200 persone inventate, un ente e un&apos;associazione di prova. Il ripristino riporta tutto all&apos;inizio della dimostrazione.</p>
            <ResetDemo />
          </Gruppo>
        )}
      </div>
    </Pagina>
  );
}
