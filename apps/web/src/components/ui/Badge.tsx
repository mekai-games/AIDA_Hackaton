import { cn } from "@/lib/utils";

export type Tone = "ok" | "wait" | "moved" | "off" | "done" | "crit" | "human" | "agent" | "neutral" | "accent";

const TONE: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok",
  wait: "bg-wait-soft text-wait",
  moved: "bg-moved-soft text-moved",
  off: "bg-off-soft text-off",
  done: "bg-done-soft text-done",
  crit: "bg-crit-soft text-crit",
  human: "bg-human-soft text-[color:var(--s-human)]",
  agent: "bg-agent-soft text-agent",
  neutral: "bg-sunken text-ink-2",
  accent: "bg-accent-soft text-accent",
};

export function Badge({ tone = "neutral", dot = false, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium leading-none", TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** Stati operativi condivisi web/iOS (vedi assets/brand/tokens.json · color.status). */
export const INVITATION_TONE: Record<string, Tone> = {
  inviato: "neutral", raggiunta: "accent", confermato: "ok", spostato: "moved", rifiutato: "off", gia_fatto: "done", irraggiungibile: "human", presentata: "done", disdetto: "off",
};
export const APPOINTMENT_TONE: Record<string, Tone> = { pending: "wait", confirmed: "ok", rescheduled: "moved", cancelled: "off", completed: "done" };
export const APPOINTMENT_LABEL: Record<string, string> = { pending: "In attesa", confirmed: "Confermato", rescheduled: "Spostato", cancelled: "Disdetto", completed: "Completato" };
