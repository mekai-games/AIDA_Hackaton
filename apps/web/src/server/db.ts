import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { env } from "./env";

/**
 * Accesso al database condiviso.
 *
 * Il database è unico per tutto l'ecosistema (Control Center, API per web e iOS, motore agentico,
 * integrazioni): ogni servizio legge e scrive lo stesso PostgreSQL, con gli stessi ruoli e la stessa
 * Row Level Security. Gli eventi in tempo reale passano anch'essi dal database (NOTIFY sul canale
 * `aida_events`), così un servizio separato li riceve senza condividere la memoria del processo.
 *
 * Due motori, stesse migrazioni (`supabase/migrations`):
 *  - DATABASE_URL impostata → PostgreSQL remoto (Supabase), driver `pg`.
 *  - DATABASE_URL assente   → PostgreSQL incorporato (PGlite) in `.data/pglite`, solo per lavorare offline.
 *
 * Tre contesti di esecuzione:
 *  - withUser(claims): ruolo `authenticated` + claim del token → RLS applicata alle letture.
 *  - withAgent(agent): ruolo `aida_agent` → solo dati organizzativi, nessun accesso allo schema clinico.
 *  - withSystem(): proprietario del database, solo per migrazioni, dati sintetici e simulazioni.
 */

export type Row = Record<string, unknown>;

export interface Q {
  all<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
  /** Esegue una funzione dopo il commit della transazione. */
  afterCommit(fn: () => void): void;
}

export interface Claims {
  sub: string;
  app_role: string;
  org?: string | null;
  citizen?: string | null;
  association?: string | null;
  name?: string;
  email?: string;
  agent?: string;
}

/** Canale NOTIFY degli eventi in tempo reale (vedi events.ts e bus.ts). */
export const EVENTS_CHANNEL = "aida_events";

interface Tx {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

interface Driver {
  kind: "postgres" | "pglite";
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Sottoscrive un canale NOTIFY; restituisce la funzione per annullare. */
  listen(channel: string, cb: (payload: string) => void): Promise<() => Promise<void>>;
}

// ───────────────────────────── PostgreSQL remoto (Supabase) ─────────────────────────────

async function postgresDriver(url: string, listenUrl: string): Promise<Driver> {
  const pg = (await import("pg")).default;
  // Stessi tipi restituiti da PGlite: bigint → number, date → mezzanotte UTC.
  pg.types.setTypeParser(20, (v: string) => Number(v));
  pg.types.setTypeParser(1082, (v: string) => new Date(`${v}T00:00:00Z`));

  const configFor = (raw: string) => {
    const u = new URL(raw);
    u.searchParams.delete("sslmode");
    const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
    return { connectionString: u.toString(), ssl: local ? undefined : { rejectUnauthorized: false } };
  };
  const config = configFor(url);
  const listenConfig = configFor(listenUrl || url);
  const pool = new pg.Pool({ ...config, max: env().database.poolSize, idleTimeoutMillis: 30_000 });
  pool.on("error", (e) => console.error("[aida] pool", e.message));

  return {
    kind: "postgres",
    async transaction(fn) {
      const client = await pool.connect();
      try {
        // Una funzione serverless congelata a metà transazione non deve tenere bloccate le tabelle:
        // Postgres la chiude (e la annulla) dopo 20 secondi di inattività. Per transazione, così vale anche
        // attraverso il pooler di Supabase, che riusa connessioni aperte con le impostazioni di allora.
        await client.query("begin; set local idle_in_transaction_session_timeout = '20s'");
        const out = await fn({
          async query(sql, params = []) {
            return (await client.query(sql, params)).rows;
          },
          async exec(sql) {
            await client.query(sql);
          },
        });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    async listen(channel, cb) {
      // Connessione dedicata e persistente (serve una connessione di sessione, non il pooler a transazioni).
      let client: InstanceType<typeof pg.Client> | null = null;
      let stopped = false;
      let delay = 1000;
      const connect = async () => {
        if (stopped) return;
        const c = new pg.Client(listenConfig);
        c.on("notification", (n) => {
          if (n.channel === channel && n.payload) cb(n.payload);
        });
        c.on("error", (e) => {
          console.error("[aida] listen", e.message);
          c.end().catch(() => {});
          if (client === c) client = null;
          setTimeout(connect, delay);
          delay = Math.min(delay * 2, 30_000);
        });
        try {
          await c.connect();
          await c.query(`listen ${channel}`);
          client = c;
          delay = 1000;
        } catch (e) {
          console.error("[aida] listen connect", (e as Error).message);
          c.end().catch(() => {});
          setTimeout(connect, delay);
          delay = Math.min(delay * 2, 30_000);
        }
      };
      await connect();
      return async () => {
        stopped = true;
        await client?.end().catch(() => {});
      };
    },
  };
}

// ───────────────────────────── PostgreSQL incorporato (PGlite) ─────────────────────────────

async function pgliteDriver(): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(env().dataDir, "pglite");
  mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  return {
    kind: "pglite",
    transaction(fn) {
      return db.transaction((tx) =>
        fn({
          async query(sql, params = []) {
            return (await tx.query(sql, params)).rows as never;
          },
          async exec(sql) {
            await tx.exec(sql);
          },
        }),
      );
    },
    async listen(channel, cb) {
      return db.listen(channel, cb);
    },
  };
}

// ───────────────────────────── Inizializzazione ─────────────────────────────

type State = { driver: Promise<Driver>; ready: Promise<void> };
const g = globalThis as unknown as { __aidaDb?: State };
const txScope = new AsyncLocalStorage<boolean>();

/** Chiave del lock consultivo che serializza migrazioni e seme tra più servizi avviati insieme. */
const INIT_LOCK = 7410_2026;

async function migrate(d: Driver) {
  await d.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock($1)", [INIT_LOCK]);
    await tx.exec(`create schema if not exists aida;
      create table if not exists aida.schema_migrations (name text primary key, applied_at timestamptz not null default now());`);
    const dir = env().migrationsDir;
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const done = new Set((await tx.query<{ name: string }>("select name from aida.schema_migrations")).map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      await tx.exec(readFileSync(path.join(dir, f), "utf8"));
      await tx.query("insert into aida.schema_migrations(name) values ($1)", [f]);
      console.log(`[aida] migrazione applicata: ${f}`);
    }
  });
}

function create(): State {
  const url = env().database.url;
  const driver = url ? postgresDriver(url, env().database.listenUrl) : pgliteDriver();
  const ready = (async () => {
    const d = await driver;
    await migrate(d);
    const { seedDemo } = await import("./seed");
    await seedDemo(); // idempotente: popola solo un database vuoto
  })();
  return { driver, ready };
}

/** Una volta per caricamento del modulo: le migrazioni nuove si applicano anche a un server già acceso. */
let migrazioniControllate: Promise<void> | null = null;

async function raw(): Promise<Driver> {
  if (!g.__aidaDb) g.__aidaDb = create();
  try {
    await g.__aidaDb.ready;
  } catch (e) {
    g.__aidaDb = undefined;
    throw e;
  }
  const driver = await g.__aidaDb.driver;
  migrazioniControllate ??= migrate(driver).catch((e) => {
    migrazioniControllate = null;
    throw e;
  });
  await migrazioniControllate;
  return driver;
}

/** Usato solo durante l'inizializzazione (seed) quando il db non è ancora "pronto". */
async function rawUnsafe(): Promise<Driver> {
  if (!g.__aidaDb) throw new Error("db non inizializzato");
  return g.__aidaDb.driver;
}

async function run<T>(d: Driver, setup: [string, unknown[]][], fn: (q: Q) => Promise<T>): Promise<T> {
  if (txScope.getStore()) {
    throw new Error("Transazione annidata non consentita: chiudi la transazione corrente prima di aprirne un'altra.");
  }
  const hooks: (() => void)[] = [];
  const result = await txScope.run(true, () =>
    d.transaction(async (tx) => {
      for (const [sql, params] of setup) await tx.query(sql, params);
      return fn({
        all: (sql, params) => tx.query(sql, params),
        async one<R>(sql: string, params?: unknown[]) {
          return ((await tx.query<R>(sql, params))[0] as R) ?? null;
        },
        exec: (sql) => tx.exec(sql),
        afterCommit: (h) => void hooks.push(h),
      });
    }),
  );
  for (const h of hooks) {
    try {
      h();
    } catch (e) {
      console.error("[aida] afterCommit", e);
    }
  }
  return result;
}

export async function withUser<T>(claims: Claims, fn: (q: Q) => Promise<T>): Promise<T> {
  return run(await raw(), [["set local role authenticated", []], ["select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]]], fn);
}

export async function withAgent<T>(agent: string, fn: (q: Q) => Promise<T>, onBehalf?: Claims): Promise<T> {
  const claims = { sub: onBehalf?.sub ?? "00000000-0000-0000-0000-000000000000", app_role: "ai_service", agent, on_behalf: onBehalf?.sub ?? null };
  return run(await raw(), [["set local role aida_agent", []], ["select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]]], fn);
}

export async function withSystem<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  return run(await raw(), [], fn);
}

/** Variante per il seed: il database è aperto ma non ancora marcato come pronto. */
export async function withSystemDuringInit<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  return run(await rawUnsafe(), [], fn);
}

/** Sottoscrive gli eventi in tempo reale pubblicati da qualunque servizio collegato al database. */
export async function listenEvents(cb: (payload: string) => void) {
  return (await raw()).listen(EVENTS_CHANNEL, cb);
}

export async function databaseKind() {
  return (await raw()).kind;
}

/**
 * Ripristina i dati sintetici: svuota le tabelle applicative (lo schema e le migrazioni restano)
 * e ripopola. Non elimina schemi: su Supabase lo schema `public` porta privilegi e impostazioni della piattaforma.
 */
export async function resetDatabase(): Promise<void> {
  await withSystem(async (q) => {
    await q.all("select pg_advisory_xact_lock($1)", [INIT_LOCK]);
    const tables = await q.all<{ t: string }>(
      `select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('public', 'clinical')`,
    );
    if (tables.length) await q.exec(`truncate ${tables.map((r) => r.t).join(", ")} restart identity cascade`);
  });
  const { seedDemo } = await import("./seed");
  await seedDemo();
}
