/** Parole e periodo di una campagna, condivisi tra elenco e dettaglio. */
const giorno = (d: string) => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" }).format(new Date(d));

export const STATO_CAMPAGNA: Record<string, { parola: string; punto: string }> = {
  active: { parola: "attiva", punto: "bg-ok" },
  draft: { parola: "bozza", punto: "border-[1.5px] border-dashed border-line-strong" },
  closed: { parola: "chiusa", punto: "bg-line-strong" },
};

export const periodo = (c: { status: string; starts_on: string; ends_on: string }) =>
  c.status === "closed"
    ? `chiusa il ${giorno(c.ends_on)}`
    : c.status === "draft"
      ? giorno(c.starts_on) === giorno(c.ends_on) ? `il ${giorno(c.starts_on)}` : `dal ${giorno(c.starts_on)} al ${giorno(c.ends_on)}`
      : `fino al ${giorno(c.ends_on)}`;
