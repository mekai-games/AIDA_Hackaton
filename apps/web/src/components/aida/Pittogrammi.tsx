import type { SVGProps } from "react";

/**
 * Pittogrammi disegnati con il tratto del filo (1,75 · estremità tonde).
 * Si usano solo dove sostituiscono una parola; per i controlli dell'interfaccia restano le icone di sistema.
 */
export type NomePitto = "busta" | "telefono" | "messaggio" | "app" | "calendario" | "mano" | "scudo" | "persona" | "persone" | "onda" | "luogo" | "documento" | "gestionale" | "orologio" | "farmacia";

const P: Record<NomePitto, React.ReactNode> = {
  busta: <><rect x="3.5" y="6" width="17" height="12" rx="3" /><path d="m4.5 8 7.5 5.5L19.5 8" /></>,
  // cornetta con il cavo a spirale del telefono fisso
  telefono: <><path d="M5 5.5c0-1 .8-1.7 1.7-1.5l2 .4c.6.1 1 .6 1 1.2l-.1 2.3c0 .5-.4.9-.9 1l-1 .2c.6 2.4 2.3 4.2 4.7 5l.4-1.1c.2-.5.6-.8 1.1-.8l2.3.2c.6 0 1.1.5 1.2 1.1l.2 2c.1.9-.6 1.7-1.5 1.7C10 17.200 5 12 5 5.5Z" /><path d="M15 3.500c1.200 0 1.200 1.600 2.400 1.600S18.600 3.500 19.800 3.500" /></>,
  messaggio: <><path d="M5 5.500h14a1.500 1.500 0 0 1 1.500 1.500v8a1.500 1.500 0 0 1-1.500 1.500h-7l-4.500 3.500v-3.500H5A1.500 1.500 0 0 1 3.500 15V7A1.500 1.500 0 0 1 5 5.500Z" /><path d="M8 10h8M8 13h5" /></>,
  app: <><rect x="7" y="3" width="10" height="18" rx="2.800" /><path d="M10.500 18h3" /></>,
  calendario: <><rect x="4" y="5" width="16" height="15" rx="4" transform="rotate(-6 12 12)" /><path d="M8.500 3.500v3M15 3v3M5 10.300l14.500-1.500" /></>,
  mano: <><path d="M12 20s-7-4.200-7-9.300A3.700 3.700 0 0 1 12 8a3.700 3.700 0 0 1 7 2.700C19 15.800 12 20 12 20Z" /><path d="M9.500 12.500q2.500 2.500 5 0" /></>,
  scudo: <><path d="M12 3.500 19 6.300v5.200c0 4-2.900 7.200-7 8.500-4.100-1.300-7-4.500-7-8.500V6.300l7-2.800Z" /><path d="m9 12 2.200 2.200L15.200 10" /></>,
  persona: <><circle cx="12" cy="8.200" r="3.700" /><path d="M5 20c.6-3.600 3.400-5.700 7-5.700s6.400 2.100 7 5.700" /></>,
  persone: <><circle cx="9" cy="8.500" r="3.200" /><path d="M3 19.500c.5-3.200 2.900-5 6-5s5.500 1.800 6 5" /><path d="M15.500 5.700a3.200 3.200 0 0 1 0 5.600M18 14.800c1.700.7 2.700 2.300 3 4.700" /></>,
  onda: <path d="M4 12v0M7.200 9v6M10.400 5.500v13M13.600 8.500v7M16.800 10.500v3M20 12v0" />,
  luogo: <><path d="M12 21s-6.500-5.600-6.500-10.500a6.500 6.500 0 0 1 13 0C18.500 15.400 12 21 12 21Z" /><circle cx="12" cy="10.500" r="2.300" /></>,
  documento: <><path d="M7 3.500h7l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-9.500A1.500 1.500 0 0 1 5.500 19V5A1.500 1.500 0 0 1 7 3.500Z" /><path d="M14 3.500v4h4M9 12.500h6M9 16h4" /></>,
  gestionale: <><rect x="3.500" y="5" width="17" height="12" rx="2.500" /><path d="M9 20.500h6M12 17v3.500M7 9.500h5M7 12.500h8" /></>,
  orologio: <><circle cx="12" cy="12" r="8" /><path d="M12 7.500V12l3 2" /></>,
  farmacia: <><rect x="4" y="4" width="16" height="16" rx="5" /><path d="M12 8.500v7M8.500 12h7" /></>,
};

export function Pitto({ name, size = 20, ...p }: { name: NomePitto; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
      {P[name]}
    </svg>
  );
}
