"use client";
import { useEffect, useRef, useState } from "react";
import { AidaIcon } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

/**
 * Cornice iPhone per le schermate reali di Aida Personal (public/mockups/*.png, dal simulatore).
 * Se un'immagine manca mostra uno stato vuoto, non un errore.
 */
export function IPhoneFrame({ src, alt, className, children }: { src?: string; alt?: string; className?: string; children?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    // onError non scatta se l'immagine è fallita prima dell'idratazione
    const t = requestAnimationFrame(() => img && img.complete && img.naturalWidth === 0 && setFailed(true));
    return () => cancelAnimationFrame(t);
  }, [src]);
  return (
    <div className={cn("site-phone relative rounded-[15%/7%] bg-teal-ink p-[3.4%]", className)}>
      <div className="relative aspect-[1206/2622] overflow-hidden rounded-[12.5%/5.8%] bg-ivory">
        {children ??
          (!failed && src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img ref={ref} src={src} alt={alt ?? ""} className="size-full object-cover object-top" loading="lazy" onError={() => setFailed(true)} />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center">
              <AidaIcon size={40} />
              <p className="text-[12px] leading-4 text-ink-3">Schermata in arrivo</p>
            </div>
          ))}
      </div>
    </div>
  );
}
