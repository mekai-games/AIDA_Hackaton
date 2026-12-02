import { cn } from "@/lib/utils";

const TZ = "Europe/Rome";
const giorno = (d: Date) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "short" }).format(d).replace(".", "");
const numero = (d: Date) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, day: "numeric" }).format(d);

/** Tessera: la forma del logo (quadrato morbido inclinato) per i momenti importanti. */
export function Tessera({ date, size = 56, tone = "campo", className }: { date: string | Date; size?: number; tone?: "campo" | "quiete" | "persona"; className?: string }) {
  const d = new Date(date);
  const toni = { campo: "bg-accent text-accent-contrast", quiete: "bg-calm text-accent", persona: "bg-persona-soft text-persona-text" };
  return (
    <span
      className={cn("inline-flex shrink-0 -rotate-6 flex-col items-center justify-center leading-none", toni[tone], className)}
      style={{ width: size, height: size, borderRadius: size * 0.26 }}
      aria-hidden
    >
      <span style={{ fontSize: size * 0.2 }} className="font-medium opacity-80">{giorno(d)}</span>
      <span style={{ fontSize: size * 0.44 }} className="cifra mt-0.5 font-bold">{numero(d)}</span>
    </span>
  );
}
