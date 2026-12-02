const TZ = "Europe/Rome";
export const fmtDay = (d: string | Date) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const fmtDayLong = (d: string | Date) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(d));
export const fmtTime = (d: string | Date) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const fmtDateTime = (d: string | Date) => `${fmtDay(d)}, ${fmtTime(d)}`;
export const fmtPct = (v: number, digits = 0) => `${(v * 100).toFixed(digits).replace(".", ",")}%`;
export const fmtInt = (n: number) => new Intl.NumberFormat("it-IT").format(n);
export function fmtAgo(d: string | Date) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 45) return "adesso";
  if (s < 3600) return `${Math.round(s / 60)} min fa`;
  if (s < 86400) return `${Math.round(s / 3600)} h fa`;
  const days = Math.round(s / 86400);
  return days === 1 ? "ieri" : `${days} giorni fa`;
}
export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
