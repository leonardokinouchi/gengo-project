import Database from "better-sqlite3";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { cookies } from "next/headers";

const deriveKey = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const COOKIE = "gengo_session";
const fallbackSalt = randomBytes(16).toString("hex");
export const OWNER_ID = "owner";
export const DATA_DIRECTORY = process.env.GENGO_DATA_DIR || path.join(process.cwd(), "src", "data");
export const FREE_ITEMS = 200;
export const FREE_AI_DAILY = 10;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function registry() {
  if (globalThis.__gengoAccounts) return globalThis.__gengoAccounts;
  mkdirSync(DATA_DIRECTORY, { recursive: true, mode: 0o700 });
  const db = new Database(path.join(DATA_DIRECTORY, "accounts.sqlite3"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
      plan TEXT NOT NULL CHECK (plan IN ('free', 'pro'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_codes (
      hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      challenge TEXT NOT NULL, redirect TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_oauth_clients (
      id TEXT PRIMARY KEY, redirects TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_oauth_pending (
      id TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect TEXT NOT NULL,
      challenge TEXT NOT NULL, state TEXT NOT NULL, resource TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mcp_connections (
      id TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempts (
      key TEXT PRIMARY KEY, expires INTEGER NOT NULL, count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_usage (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(account_id, day)
    );
  `);
  globalThis.__gengoAccounts = db;
  return db;
}

export function checkOrigin(request) {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (process.env.NODE_ENV === "development" && host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    url.host = host;
  }
  const expected = process.env.GENGO_ORIGIN || url.origin;
  if ((origin && origin !== expected) || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new RequestError(403, "Origem da solicitação inválida.");
  }
}

export async function getAccount() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[\da-f]{64}$/.test(token)) return null;
  return registry().prepare(`
    SELECT accounts.id, accounts.email, accounts.plan FROM sessions
    JOIN accounts ON accounts.id = sessions.account_id
    WHERE sessions.hash = ? AND sessions.expires > ?
  `).get(digest(token), Date.now()) || null;
}

export function routeError(error) {
  if (error instanceof RequestError) return Response.json({ ok: false, message: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return Response.json({ ok: false, message: "Solicitação inválida." }, { status: 400 });
  console.error("Gengo request failed", error?.code || error?.name);
  return Response.json({ ok: false, message: "Não foi possível concluir a operação." }, { status: 500 });
}

export function agentAccount(request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (gm_[A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) return null;
  return registry().prepare(`
    SELECT accounts.id, accounts.email, accounts.plan FROM mcp_connections
    JOIN accounts ON accounts.id = mcp_connections.account_id
    WHERE hash = ? AND expires > ?
  `).get(digest(token), Date.now());
}

export function protectedRoute(handler) {
  return async (request) => {
    try {
      if (request.method !== "GET") checkOrigin(request);
      const account = request.headers.has("authorization") ? agentAccount(request) : await getAccount();
      if (!account) throw new RequestError(401, "Entre na sua conta para continuar.");
      return await handler(request, account);
    } catch (error) {
      return routeError(error);
    }
  };
}

function limitAttempts(request, email) {
  const db = registry();
  const now = Date.now();
  const expiry = now + 15 * 60 * 1000;
  const update = db.prepare(`
    INSERT INTO attempts VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET expires = CASE WHEN expires <= @now THEN excluded.expires ELSE expires END,
      count = CASE WHEN expires <= @now THEN 1 ELSE count + 1 END
    RETURNING count
  `);
  const address = request.headers.get("x-real-ip") || "local";
  const count = db.transaction(() => {
    db.prepare("DELETE FROM attempts WHERE expires <= ?").run(now);
    return [
      update.get(digest(`ip:${address}`), expiry, { now }).count,
      update.get(digest(`login:${address}:${email}`), expiry, { now }).count,
    ];
  })();
  if (count[0] > 40 || count[1] > 8) throw new RequestError(429, "Aguarde alguns minutos antes de tentar novamente.");
}

async function passwordKey(password, salt) {
  return deriveKey(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}

async function beginSession(accountId) {
  const token = randomBytes(32).toString("hex");
  const db = registry();
  const store = await cookies();
  const old = store.get(COOKIE)?.value;
  db.prepare("DELETE FROM sessions WHERE expires <= ? OR hash = ?").run(Date.now(), old ? digest(old) : "");
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), accountId, Date.now() + SESSION_SECONDS * 1000);
  store.set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_SECONDS,
  });
}

export async function authenticate(request, body) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 1 || password.length > 128) {
    throw new RequestError(400, "Informe um e-mail e uma senha válidos.");
  }
  limitAttempts(request, email);
  const db = registry();
  const existing = db.prepare("SELECT id, password FROM accounts WHERE email = ?").get(email);
  if (body.mode === "register") {
    if (password.length < 12) throw new RequestError(400, "Use pelo menos 12 caracteres na senha.");
    const isOwner = Boolean(process.env.GENGO_OWNER_EMAIL && email === process.env.GENGO_OWNER_EMAIL);
    if (isOwner && !existing) {
      const expected = process.env.GENGO_OWNER_SETUP_HASH || "";
      const supplied = typeof body.setupCode === "string" ? body.setupCode.slice(0, 128) : "";
      if (!/^[\da-f]{64}$/.test(expected) || !timingSafeEqual(Buffer.from(digest(supplied), "hex"), Buffer.from(expected, "hex"))) {
        throw new RequestError(403, "A configuração da conta proprietária exige o código de ativação da VPS.");
      }
    }
    if (existing) throw new RequestError(409, "Use a opção Entrar para acessar uma conta existente.");
    const salt = randomBytes(16).toString("hex");
    const hash = await passwordKey(password, salt);
    const id = isOwner ? OWNER_ID : randomUUID();
    const inserted = db.prepare("INSERT INTO accounts VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
      .run(id, email, `${salt}:${hash.toString("hex")}`, isOwner ? "pro" : "free");
    if (!inserted.changes) throw new RequestError(409, "Use a opção Entrar para acessar uma conta existente.");
    await beginSession(id);
  } else {
    const [salt, expected] = existing?.password.split(":") || [fallbackSalt, ""];
    const hash = await passwordKey(password, salt);
    if (!existing || !timingSafeEqual(hash, Buffer.from(expected, "hex"))) throw new RequestError(401, "E-mail ou senha incorretos.");
    await beginSession(existing.id);
  }
}

export async function logout() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) registry().prepare("DELETE FROM sessions WHERE hash = ?").run(digest(token));
  store.delete(COOKIE);
}

export function reserveAiRequest(account) {
  if (account.plan === "pro") return;
  const day = new Date().toISOString().slice(0, 10);
  const result = registry().prepare(`
    INSERT INTO ai_usage VALUES (?, ?, 1)
    ON CONFLICT(account_id, day) DO UPDATE SET count = count + 1 WHERE count < ?
  `).run(account.id, day, FREE_AI_DAILY);
  if (!result.changes) throw new RequestError(429, "Você atingiu o limite diário de IA do plano Free.");
}
