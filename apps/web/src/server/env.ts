import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/**
 * Configurazione lato server. Nessun segreto passa mai al client o all'app iOS.
 * In sviluppo locale la chiave di Claude può essere letta da un file fuori dal repository
 * (AIDA_SECRETS_FILE, default ~/.mekai-hub/aida.env), così non finisce nel codice.
 */
function readSecretsFile(): Record<string, string> {
  const file = process.env.AIDA_SECRETS_FILE || path.join(homedir(), ".mekai-hub", "aida.env");
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

let cached: ReturnType<typeof build> | null = null;

function build() {
  const fileSecrets = process.env.NODE_ENV === "production" ? {} : readSecretsFile();
  const anthropicKey = process.env.ANTHROPIC_API_KEY || fileSecrets.ANTHROPIC_API_KEY || "";
  const allowed = (process.env.AIDA_ALLOWED_NUMBERS || "")
    .split(",")
    .map((s) => s.replace(/\s+/g, ""))
    .filter(Boolean);
  return {
    dataDir: process.env.AIDA_DATA_DIR ? path.resolve(/* turbopackIgnore: true */ process.env.AIDA_DATA_DIR) : path.resolve(/* turbopackIgnore: true */ process.cwd(), ".data"),
    database: {
      // PostgreSQL condiviso (Supabase, "Session pooler"). Se assente: PGlite locale in dataDir.
      url: process.env.DATABASE_URL || fileSecrets.DATABASE_URL || "",
      // Connessione di sessione per LISTEN (eventi in tempo reale). Serve quando DATABASE_URL punta al
      // "Transaction pooler" (porta 6543, consigliato su Vercel), che non mantiene le sottoscrizioni.
      listenUrl: process.env.DATABASE_LISTEN_URL || fileSecrets.DATABASE_LISTEN_URL || "",
      poolSize: Number(process.env.AIDA_DB_POOL_SIZE || 5),
    },
    migrationsDir: path.resolve(/* turbopackIgnore: true */ process.cwd(), "../../supabase/migrations"),
    demoMode: (process.env.AIDA_DEMO_MODE ?? "true") !== "false",
    baseUrl: process.env.AIDA_BASE_URL || "http://localhost:3000",
    jwtSecret: process.env.AIDA_JWT_SECRET || "",
    claude: {
      apiKey: anthropicKey,
      enabled: anthropicKey.length > 20 && process.env.AIDA_DISABLE_AI !== "true",
      model: process.env.AIDA_CLAUDE_MODEL || "claude-opus-5-5",
    },
    channels: {
      // Nessun fornitore di telefonia configurato nel prototipo: chiamate e SMS sono simulati.
      telephonyConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
      allowedNumbers: allowed,
    },
    push: { apnsConfigured: Boolean(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID) },
  };
}

export function env() {
  if (!cached) cached = build();
  return cached;
}
