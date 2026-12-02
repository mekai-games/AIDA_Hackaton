import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { env } from "./env";

/**
 * Accesso al database condiviso.
 * In locale: PostgreSQL incorporato (PGlite) salvato su disco, con le stesse migrazioni
 * pensate per Supabase (schemi, ruoli, Row Level Security).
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
  /** Esegue una funzione dopo il commit della transazione (es. pubblicare eventi in tempo reale). */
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

type State = { db: PGlite; ready: Promise<void> };
const g = globalThis as unknown as { __aidaDb?: State };
const txScope = new AsyncLocalStorage<boolean>();

function wrap(tx: Transaction, hooks: (() => void)[]): Q {
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      const r = await tx.query<T>(sql, params);
      return r.rows;
    },
    async one<T>(sql: string, params: unknown[] = []) {
      const r = await tx.query<T>(sql, params);
      return (r.rows[0] as T) ?? null;
    },
    async exec(sql: string) {
      await tx.exec(sql);
    },
    afterCommit(fn) {
      hooks.push(fn);
    },
  };
}

async function migrate(db: PGlite) {
  await db.exec(`create schema if not exists aida;
    create table if not exists aida.schema_migrations (name text primary key, applied_at timestamptz not null default now());`);
  const dir = env().migrationsDir;
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await db.query<{ name: string }>("select name from aida.schema_migrations")).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(path.join(dir, f), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into aida.schema_migrations(name) values ($1)", [f]);
    });
  }
}

function create(): State {
  const dir = path.join(env().dataDir, "pglite");
  mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  const ready = (async () => {
    await db.waitReady;
    await migrate(db);
    const n = await db.query<{ n: number }>("select count(*)::int as n from public.citizens");
    if ((n.rows[0]?.n ?? 0) === 0) {
      const { seedDemo } = await import("./seed");
      await seedDemo();
    }
  })();
  return { db, ready };
}

/** Una volta per caricamento del modulo: le migrazioni nuove si applicano anche a un server già acceso. */
let migrazioniControllate: Promise<void> | null = null;

async function raw(): Promise<PGlite> {
  if (!g.__aidaDb) g.__aidaDb = create();
  try {
    await g.__aidaDb.ready;
  } catch (e) {
    g.__aidaDb = undefined;
    throw e;
  }
  const db = g.__aidaDb.db;
  migrazioniControllate ??= migrate(db).catch((e) => {
    migrazioniControllate = null;
    throw e;
  });
  await migrazioniControllate;
  return db;
}

/** Usato solo durante l'inizializzazione (seed) quando il db non è ancora "pronto". */
export async function rawUnsafe(): Promise<PGlite> {
  if (!g.__aidaDb) throw new Error("db non inizializzato");
  await g.__aidaDb.db.waitReady;
  return g.__aidaDb.db;
}

async function run<T>(db: PGlite, setup: string[], params: unknown[][], fn: (q: Q) => Promise<T>): Promise<T> {
  if (txScope.getStore()) {
    throw new Error("Transazione annidata non consentita: chiudi la transazione corrente prima di aprirne un'altra.");
  }
  const hooks: (() => void)[] = [];
  const result = await txScope.run(true, () =>
    db.transaction(async (tx) => {
      for (let i = 0; i < setup.length; i++) await tx.query(setup[i], params[i] ?? []);
      return fn(wrap(tx, hooks));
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
  const db = await raw();
  return run(db, ["set local role authenticated", "select set_config('request.jwt.claims', $1, true)"], [[], [JSON.stringify(claims)]], fn);
}

export async function withAgent<T>(agent: string, fn: (q: Q) => Promise<T>, onBehalf?: Claims): Promise<T> {
  const db = await raw();
  const claims = { sub: onBehalf?.sub ?? "00000000-0000-0000-0000-000000000000", app_role: "ai_service", agent, on_behalf: onBehalf?.sub ?? null };
  return run(db, ["set local role aida_agent", "select set_config('request.jwt.claims', $1, true)"], [[], [JSON.stringify(claims)]], fn);
}

export async function withSystem<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const db = await raw();
  return run(db, [], [], fn);
}

/** Variante per il seed: il database è aperto ma non ancora marcato come pronto. */
export async function withSystemDuringInit<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const db = await rawUnsafe();
  return run(db, [], [], fn);
}

export async function resetDatabase(): Promise<void> {
  const db = await raw();
  await db.exec(`drop schema public cascade; drop schema clinical cascade; drop schema aida cascade; create schema public;
    grant usage on schema public to public;`);
  await migrate(db);
  const { seedDemo } = await import("./seed");
  await seedDemo();
}
