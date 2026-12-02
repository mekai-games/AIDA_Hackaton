import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Marchio Aida: immagini ORIGINALI fornite (assets/brand), mai ridisegnate.
 * icon: 189×177 · wordmark: dimensioni originali del ritaglio.
 */
export function AidaIcon({ size = 32, className, priority }: { size?: number; className?: string; priority?: boolean }) {
  return <Image src="/brand/aida-icon.png" alt="Aida" width={Math.round(size * (189 / 177))} height={size} className={cn("select-none", className)} priority={priority} />;
}

export function AidaWordmark({ height = 22, className, priority }: { height?: number; className?: string; priority?: boolean }) {
  return <Image src="/brand/aida-wordmark.png" alt="aida" width={Math.round(height * (357 / 136))} height={height} className={cn("select-none", className)} priority={priority} />;
}

export function AidaLogo({ height = 28, className, priority }: { height?: number; className?: string; priority?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)} aria-label="Aida">
      <AidaIcon size={height} priority={priority} />
      <AidaWordmark height={Math.round(height * 0.72)} priority={priority} />
    </span>
  );
}
