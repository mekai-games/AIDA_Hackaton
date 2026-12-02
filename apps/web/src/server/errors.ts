export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Risorsa") => new AppError(404, "not_found", `${what}: non disponibile o non accessibile.`);
export const badRequest = (msg: string, details?: unknown) => new AppError(400, "bad_request", msg, details);
export const unauthorized = () => new AppError(401, "unauthorized", "Accesso richiesto.");
export const forbidden = (msg = "Operazione non consentita per il tuo ruolo.") => new AppError(403, "forbidden", msg);
export const conflict = (msg: string) => new AppError(409, "conflict", msg);

/** Blocco deterministico del Guardian: motivazione sempre esplicita. */
export class GuardianBlock extends AppError {
  constructor(
    public rule: string,
    message: string,
    public requiresConfirmation = false,
  ) {
    super(requiresConfirmation ? 409 : 403, requiresConfirmation ? "confirmation_required" : "guardian_blocked", message, { rule });
  }
}
