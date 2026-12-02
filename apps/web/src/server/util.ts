import { randomBytes } from "node:crypto";

export const TZ = "Europe/Rome";

/** Codice casuale lungo e non indovinabile per i link senza login (nessun dato personale nell'URL). */
export function linkCode(bytes = 18): string {
  return randomBytes(bytes).toString("base64url");
}

/** Generatore pseudo-casuale con seme: stessi dati e stessa simulazione a ogni esecuzione. */
export function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
  };
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("it-IT", { timeZone: TZ, ...opts });

/** "sabato 19 dicembre" */
export function dayLong(d: Date | string): string {
  return fmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(d));
}
/** "9:30" */
export function timeShort(d: Date | string): string {
  return fmt({ hour: "numeric", minute: "2-digit" }).format(new Date(d));
}
/** "sabato 19 dicembre alle 9:30" */
export function whenLong(d: Date | string): string {
  return `${dayLong(d)} alle ${timeShort(d)}`;
}
/** "19/12" */
export function dayShort(d: Date | string): string {
  return fmt({ day: "2-digit", month: "2-digit" }).format(new Date(d));
}
/** Ora "detta" per la voce: "nove e trenta" non serve; la sintesi legge bene "9:30". */
export function spokenTime(d: Date | string): string {
  const parts = fmt({ hour: "numeric", minute: "2-digit" }).formatToParts(new Date(d));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  if (m === 0) return `${h}`;
  if (m === 30) return `${h} e mezza`;
  return `${h} e ${m}`;
}

export function romeParts(d: Date) {
  const p = fmt({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { y: Number(get("year")), m: Number(get("month")), d: Number(get("day")), hh: Number(get("hour")), mm: Number(get("minute")), wd: get("weekday") };
}

/** Crea una data assoluta da data/ora locali di Roma (gestisce l'ora legale). */
export function romeDate(y: number, m: number, d: number, hh = 0, mm = 0): Date {
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm);
  const p = romeParts(new Date(utcGuess));
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh % 24, p.mm);
  const offset = asUtc - utcGuess; // millisecondi di anticipo di Roma su UTC
  return new Date(utcGuess - offset);
}

export function startOfRomeDay(d: Date): Date {
  const p = romeParts(d);
  return romeDate(p.y, p.m, p.d, 0, 0);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

/** 0 = domenica … 6 = sabato, nel fuso di Roma. */
export function romeWeekday(d: Date): number {
  const p = romeParts(d);
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}

export function ageFromBirthYear(y: number, now = new Date()): number {
  return now.getFullYear() - y;
}

export function maskPhone(p?: string | null): string {
  if (!p) return "—";
  const digits = p.replace(/\D/g, "");
  return `${p.trim().slice(0, 3)} ··· ${digits.slice(-3)}`;
}

export function phoneDigitsSpoken(p: string): string {
  return p.replace(/\D/g, "").split("").join(" ");
}

export const PROGRAM_LABEL: Record<string, string> = {
  mammografia: "mammografia di screening",
  cervicale: "screening cervicale (test HPV o Pap test)",
  giornata: "giornata di prevenzione",
  visita: "visita",
};

export const PROGRAM_SHORT: Record<string, string> = {
  mammografia: "Mammografia",
  cervicale: "Screening cervicale",
  giornata: "Giornata di prevenzione",
  visita: "Visita",
};

/** Temi degli eventi di prevenzione (anche programma dei posti prenotabili). */
export const EVENT_TOPIC_LABEL: Record<string, string> = {
  mammografia: "Mammografia",
  cervicale: "Pap test e HPV test",
  colon: "Colon-retto",
  vaccinazioni: "Vaccinazioni",
  cuore: "Cuore e pressione",
  diabete: "Diabete",
  pelle: "Pelle e nei",
  vista_udito: "Vista e udito",
  bocca: "Salute della bocca",
  salute_mentale: "Benessere psicologico",
  stili_di_vita: "Stili di vita",
  generale: "Prevenzione in generale",
  altro: "Altro",
};

export const EVENT_KIND_LABEL: Record<string, string> = {
  esame: "Esame",
  vaccinazione: "Vaccinazione",
  informativa: "Incontro informativo",
  incontro: "Incontro",
  laboratorio: "Laboratorio",
  attivita_fisica: "Attività fisica",
  online: "Online",
  accompagnamento: "Accompagnamento",
  sportello: "Sportello",
  altro: "Altro",
};
