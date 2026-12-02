/** Sistema di movimento condiviso (docs/redesign/08-motion.md). Stessi valori dei token iOS. */
export const D = { tocco: 0.09, breve: 0.18, media: 0.32, ampia: 0.52, impulso: 0.9 } as const;
export const E = {
  arrivo: [0.16, 1, 0.3, 1] as [number, number, number, number],
  uscita: [0.4, 0, 1, 1] as [number, number, number, number],
  passo: [0.2, 0.8, 0.2, 1] as [number, number, number, number],
};
export const S = {
  morbida: { type: "spring" as const, stiffness: 260, damping: 26 },
  viva: { type: "spring" as const, stiffness: 420, damping: 18 },
};
/** Scarto tra elementi in sequenza (al massimo otto elementi). */
export const SCARTO = 0.04;
export const passo = (i: number) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: D.media, ease: E.arrivo, delay: Math.min(i, 8) * SCARTO } });
