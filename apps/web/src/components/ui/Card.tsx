import { cn } from "@/lib/utils";

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-surface shadow-xs", className)} {...p}>{children}</div>;
}

export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 px-5 pt-4", className)}>
      <div className="min-w-0">
        <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
        {description && <p className="mt-0.5 text-[12.5px] leading-5 text-ink-3">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[11.5px] font-semibold uppercase tracking-[0.12em] text-sage-strong", className)}>{children}</p>;
}

/** Etichetta obbligatoria per tutto ciò che è simulato o sintetico. */
export function SimBadge({ kind = "simulated", className }: { kind?: "simulated" | "synthetic" | "decorative"; className?: string }) {
  const label = { simulated: "Simulato", synthetic: "Dati sintetici", decorative: "Animazione decorativa" }[kind];
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-full border border-dashed border-line-strong px-2 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-3", className)} title={kind === "simulated" ? "Nessuna chiamata o SMS reale: canale simulato" : undefined}>
      {label}
    </span>
  );
}
