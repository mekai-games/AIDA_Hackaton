import { cn } from "@/lib/utils";

/** Identità grafica dei moduli agentici: forme geometriche morbide, palette del marchio (tokens.json · agents). */
export const AGENT_META: Record<string, { name: string; short: string; color: string; soft: string }> = {
  orchestrator: { name: "Aida Orchestrator", short: "Orchestrator", color: "var(--aida-teal)", soft: "var(--aida-mint-soft)" },
  outreach: { name: "Outreach Agent", short: "Outreach", color: "var(--aida-sage-strong)", soft: "var(--aida-mint-mist)" },
  voice: { name: "Voice Agent", short: "Voice", color: "var(--aida-coral-strong)", soft: "var(--aida-coral-soft)" },
  scheduling: { name: "Scheduling Agent", short: "Scheduling", color: "var(--aida-teal)", soft: "var(--aida-mint-mist)" },
  memory: { name: "Memory Agent", short: "Memory", color: "var(--aida-sage-strong)", soft: "var(--aida-mint-soft)" },
  navigator: { name: "Care Navigator", short: "Navigator", color: "var(--aida-sage)", soft: "var(--aida-mint-mist)" },
  community: { name: "Community Agent", short: "Community", color: "var(--aida-coral-strong)", soft: "var(--aida-coral-soft)" },
  insight: { name: "Insight Agent", short: "Insight", color: "var(--aida-teal-deep)", soft: "var(--aida-mint-soft)" },
  guardian: { name: "Guardian", short: "Guardian", color: "var(--c-text)", soft: "var(--c-surface-sunken)" },
};

export function GlyphPaths({ agent, color }: { agent: string; color: string }) {
  const s = { fill: "none", stroke: color, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (agent) {
    case "orchestrator":
      return (
        <>
          <circle cx="12" cy="12" r="3.2" fill={color} />
          <circle cx="12" cy="12" r="7" {...s} strokeDasharray="2.6 2.4" />
        </>
      );
    case "outreach":
      return (
        <>
          <circle cx="7" cy="17" r="1.8" fill={color} />
          <path d="M7 11.5a5.5 5.5 0 0 1 5.5 5.5M7 6.5A10.5 10.5 0 0 1 17.5 17" {...s} />
        </>
      );
    case "voice":
      return <path d="M5 12v0M8.5 9v6M12 6v12M15.5 9v6M19 11v2" {...s} strokeWidth={2} />;
    case "scheduling":
      return (
        <>
          <rect x="5" y="5" width="6" height="6" rx="1.8" {...s} />
          <rect x="13" y="5" width="6" height="6" rx="1.8" fill={color} stroke={color} strokeWidth={1.8} />
          <rect x="5" y="13" width="6" height="6" rx="1.8" {...s} />
          <rect x="13" y="13" width="6" height="6" rx="1.8" {...s} />
        </>
      );
    case "memory":
      return (
        <>
          <rect x="5" y="5.5" width="14" height="4" rx="2" {...s} />
          <rect x="5" y="10.5" width="14" height="4" rx="2" fill={color} stroke={color} strokeWidth={1.8} />
          <rect x="5" y="15.5" width="9" height="3" rx="1.5" {...s} />
        </>
      );
    case "navigator":
      return (
        <>
          <path d="M6 18c3-1 3-5 6-6s3-5 6-6" {...s} />
          <circle cx="6" cy="18" r="1.8" fill={color} />
          <circle cx="18" cy="6" r="1.8" fill={color} />
        </>
      );
    case "community":
      return (
        <>
          <circle cx="9" cy="12" r="4" {...s} />
          <circle cx="15" cy="12" r="4" {...s} />
        </>
      );
    case "insight":
      return <path d="M6 18v-4M10 18v-7M14 18v-5M18 18V7" {...s} strokeWidth={2.2} />;
    case "guardian":
      return <path d="M12 4.5 18 7v4.6c0 3.5-2.5 6.3-6 7.4-3.5-1.1-6-3.9-6-7.4V7l6-2.5Z M9.5 12l1.8 1.8 3.4-3.6" {...s} />;
    default:
      return <circle cx="12" cy="12" r="5" {...s} />;
  }
}

export function AgentGlyph({ agent, size = 28, className, active }: { agent: string; size?: number; className?: string; active?: boolean }) {
  const m = AGENT_META[agent] ?? AGENT_META.orchestrator;
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center rounded-[30%]", className)} style={{ width: size, height: size, background: m.soft }} title={m.name}>
      {active && <span className="absolute inset-0 animate-ping rounded-[30%] motion-reduce:hidden" style={{ background: m.soft }} />}
      <svg viewBox="0 0 24 24" width={size * 0.72} height={size * 0.72} aria-hidden className="relative">
        <GlyphPaths agent={agent} color={m.color} />
      </svg>
    </span>
  );
}
