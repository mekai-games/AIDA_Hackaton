import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { type Claims, withSystem } from "./db";
import { env } from "./env";
import { unauthorized } from "./errors";
import { emit } from "./events";

export const ACCESS_TTL_S = 60 * 60; // 1 ora
export const REFRESH_TTL_S = 60 * 60 * 24 * 30; // 30 giorni, con rotazione
export const COOKIE = "aida_session";

export type AppRole = "citizen" | "institutional_operator" | "association_operator" | "authorized_delegate" | "administrator" | "ai_service";

export interface SessionUser {
  id: string;
  email: string;
  role: AppRole;
  displayName: string;
  organizationId: string | null;
  citizenId: string | null;
  associationId: string | null;
}

// ───────────── Password (scrypt) ─────────────
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, s, k] = stored.split("$");
  if (alg !== "scrypt" || !s || !k) return false;
  const key = scryptSync(pw, Buffer.from(s, "base64"), 32, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(k, "base64");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

// ───────────── Segreto di firma ─────────────
let secretCache: Uint8Array | null = null;
function secret(): Uint8Array {
  if (secretCache) return secretCache;
  let s = env().jwtSecret;
  if (!s && process.env.VERCEL) {
    // Su Vercel il filesystem non è scrivibile e ogni istanza genererebbe un segreto diverso.
    throw new Error("AIDA_JWT_SECRET mancante: impostala nelle variabili d'ambiente del progetto.");
  }
  if (!s) {
    const file = path.join(env().dataDir, "jwt-secret");
    if (existsSync(file)) s = readFileSync(file, "utf8").trim();
    else {
      mkdirSync(env().dataDir, { recursive: true });
      s = randomBytes(48).toString("base64url");
      writeFileSync(file, s, { mode: 0o600 });
    }
  }
  secretCache = new TextEncoder().encode(s);
  return secretCache;
}

// ───────────── Token ─────────────
export function claimsFor(u: SessionUser): Claims {
  return {
    sub: u.id,
    app_role: u.role,
    org: u.organizationId,
    citizen: u.citizenId,
    association: u.associationId,
    name: u.displayName,
    email: u.email,
  };
}

export async function signAccess(u: SessionUser, ttlSeconds: number = ACCESS_TTL_S): Promise<string> {
  return new SignJWT({ ...claimsFor(u) } as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("aida")
    .setAudience("aida-api")
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secret());
}

export async function verifyAccess(token: string): Promise<SessionUser> {
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer: "aida", audience: "aida-api" });
    return {
      id: String(payload.sub),
      email: String(payload.email ?? ""),
      role: payload.app_role as AppRole,
      displayName: String(payload.name ?? ""),
      organizationId: (payload.org as string) ?? null,
      citizenId: (payload.citizen as string) ?? null,
      associationId: (payload.association as string) ?? null,
    };
  } catch {
    throw unauthorized();
  }
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

type UserRow = {
  id: string;
  email: string;
  role: AppRole;
  display_name: string;
  organization_id: string | null;
  citizen_id: string | null;
  password_hash: string;
  association_id: string | null;
};

const USER_SQL = `select u.id, u.email, u.role, u.display_name, u.organization_id, u.citizen_id, u.password_hash,
  (select a.id from associations a where a.organization_id = u.organization_id) as association_id
  from app_users u`;

function toSession(r: UserRow): SessionUser {
  return {
    id: r.id,
    email: r.email,
    role: r.role,
    displayName: r.display_name,
    organizationId: r.organization_id,
    citizenId: r.citizen_id,
    associationId: r.association_id,
  };
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: SessionUser;
}

async function issue(u: SessionUser, userAgent?: string): Promise<Tokens> {
  const refresh = randomBytes(32).toString("base64url");
  await withSystem(async (q) => {
    await q.all(`insert into auth_sessions (user_id, refresh_hash, user_agent, expires_at) values ($1, $2, $3, now() + interval '${REFRESH_TTL_S} seconds')`, [
      u.id,
      sha(refresh),
      userAgent?.slice(0, 200) ?? null,
    ]);
    await q.all("update app_users set last_login_at = now() where id = $1", [u.id]);
  });
  return { accessToken: await signAccess(u), refreshToken: refresh, expiresIn: ACCESS_TTL_S, user: u };
}

export async function loginWithPassword(email: string, password: string, userAgent?: string): Promise<Tokens> {
  const row = await withSystem((q) => q.one<UserRow>(`${USER_SQL} where lower(u.email) = lower($1)`, [email.trim()]));
  if (!row || !verifyPassword(password, row.password_hash)) throw unauthorized();
  return issue(toSession(row), userAgent);
}

/** Accesso rapido agli account sintetici, disponibile solo in modalità dimostrativa. */
export async function loginDemo(key: string, userAgent?: string): Promise<Tokens> {
  if (!env().demoMode) throw unauthorized();
  const row = await withSystem((q) => q.one<UserRow>(`${USER_SQL} where u.is_demo and u.email = $1`, [`${key}@demo.aida.local`]));
  if (!row) throw unauthorized();
  return issue(toSession(row), userAgent);
}

/** ASL Demo (vedi FIXED.asl in seed.ts: non importato per evitare il ciclo seed → auth). */
const DEMO_ASL_ID = "a1da0000-0000-4000-8000-000000000001";

/**
 * Account dimostrativo nuovo e vuoto: crea un cittadino sintetico con il nome scelto sul momento,
 * senza inviti né appuntamenti, e apre la sessione. Solo in modalità dimostrativa.
 * La password è casuale e non viene mai restituita: si entra solo da qui, una volta.
 */
export async function createDemoCitizen(firstName: string, lastName: string, userAgent?: string): Promise<Tokens> {
  if (!env().demoMode) throw unauthorized();
  const row = await withSystem(async (q) => {
    const c = await q.one<{ id: string }>(
      `insert into citizens (organization_id, first_name, last_name, sex, birth_year, district, language, address_status)
       values ($1, $2, $3, 'F', $4, 'Centro', 'it', 'valido') returning id`,
      [DEMO_ASL_ID, firstName, lastName, new Date().getFullYear() - 40],
    );
    if (!c) throw unauthorized();
    await q.all(`insert into contact_profiles (citizen_id, contact_preference, language, updated_source) values ($1, 'indifferente', 'it', 'iniziale')`, [c.id]);
    const nome = lastName ? `${firstName} ${lastName}` : firstName;
    const u = await q.one<{ id: string }>(
      `insert into app_users (email, password_hash, role, display_name, citizen_id) values ($1, $2, 'citizen', $3, $4) returning id`,
      [`nuovo-${c.id.slice(0, 8)}@demo.aida.local`, hashPassword(randomBytes(24).toString("base64url")), nome, c.id],
    );
    if (!u) throw unauthorized();
    await q.all(`insert into notifications (user_id, citizen_id, kind, title, body) values ($1, $2, 'percorso', 'Benvenuto in Aida', 'Qui troverai i tuoi percorsi quando l''ente ti invita.')`, [u.id, c.id]);
    // Il Control Center lo vede dal vivo, nella coda «Nuove nell'app».
    await emit(q, { type: "citizen.app_signup", summary: `${firstName} ha creato un account in Aida Personal · dimostrativo`, actorKind: "citizen", actorId: u.id, citizenId: c.id, organizationId: DEMO_ASL_ID, origin: "simulated" });
    return q.one<UserRow>(`${USER_SQL} where u.id = $1`, [u.id]);
  });
  if (!row) throw unauthorized();
  return issue(toSession(row), userAgent);
}

export async function refreshSession(refreshToken: string, userAgent?: string): Promise<Tokens> {
  const h = sha(refreshToken);
  const row = await withSystem(async (q) => {
    const s = await q.one<{ id: string; user_id: string }>(
      "select id, user_id from auth_sessions where refresh_hash = $1 and revoked_at is null and expires_at > now()",
      [h],
    );
    if (!s) return null;
    await q.all("update auth_sessions set revoked_at = now() where id = $1", [s.id]); // rotazione
    return q.one<UserRow>(`${USER_SQL} where u.id = $1`, [s.user_id]);
  });
  if (!row) throw unauthorized();
  return issue(toSession(row), userAgent);
}

export async function revokeRefresh(refreshToken: string) {
  await withSystem((q) => q.all("update auth_sessions set revoked_at = now() where refresh_hash = $1", [sha(refreshToken)]));
}

/** Legge l'utente dalla richiesta: Bearer (app iOS) oppure cookie httpOnly (web). */
export async function authFromRequest(req: Request): Promise<SessionUser | null> {
  const h = req.headers.get("authorization");
  if (h?.startsWith("Bearer ")) return verifyAccess(h.slice(7));
  const jar = await cookies();
  const c = jar.get(COOKIE)?.value;
  if (c) {
    try {
      return await verifyAccess(c);
    } catch {
      return null;
    }
  }
  return null;
}

/** Per i Server Component del Control Center. */
export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const c = jar.get(COOKIE)?.value;
  if (!c) return null;
  try {
    return await verifyAccess(c);
  } catch {
    return null;
  }
}
