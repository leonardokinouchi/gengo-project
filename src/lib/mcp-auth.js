import { createHash, randomBytes, randomUUID } from "node:crypto";
import { registry, RequestError } from "@/lib/accounts";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const valid = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

export function validConnection({ redirect, challenge, state }) {
  const port = typeof redirect === "string" && /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/callback$/.exec(redirect)?.[1];
  return Boolean(port && Number(port) >= 1024 && Number(port) <= 65535 && valid(challenge) && valid(state));
}

export function authorize(account, body, binding) {
  if ((!binding && !validConnection(body)) || body.accountId !== account.id) {
    throw new RequestError(400, "Solicitação inválida ou conta alterada. Reinicie a conexão.");
  }
  const code = secret();
  const db = registry();
  db.prepare("DELETE FROM mcp_codes WHERE expires <= ?").run(Date.now());
  db.prepare("INSERT INTO mcp_codes VALUES (?, ?, ?, ?, ?)")
    .run(codeHash(code, binding), account.id, body.challenge, body.redirect, Date.now() + 60000);
  return { code };
}

function codeHash(code, binding) {
  return digest(binding ? JSON.stringify([code, binding.clientId, binding.resource]) : code);
}

export function exchange({ code, verifier, redirect }, binding) {
  const invalid = new RequestError(400, "Código inválido, expirado ou já utilizado.");
  if (!valid(code) || typeof verifier !== "string" || !/^[A-Za-z0-9_~.-]{43,128}$/.test(verifier)
      || typeof redirect !== "string") throw invalid;
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const db = registry();
  return db.transaction(() => {
    const row = db.prepare(`
      DELETE FROM mcp_codes WHERE hash = ? AND challenge = ? AND redirect = ? AND expires > ?
      RETURNING account_id
    `).get(codeHash(code, binding), challenge, redirect, Date.now());
    if (!row) throw invalid;
    const token = "gm_" + secret();
    const now = Date.now();
    const expires = now + 30 * 86400000;
    db.prepare("DELETE FROM mcp_connections WHERE expires <= ?").run(now);
    db.prepare("INSERT INTO mcp_connections VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), digest(token), row.account_id, now, expires);
    return { token, expires };
  }).immediate();
}

export function connections(account) {
  return registry().prepare(`
    SELECT id, created, expires FROM mcp_connections WHERE account_id = ? AND expires > ? ORDER BY created DESC
  `).all(account.id, Date.now());
}

export function revoke(account, id) {
  if (typeof id !== "string") throw new RequestError(400, "Conexão inválida.");
  registry().prepare("DELETE FROM mcp_connections WHERE account_id = ? AND id = ?").run(account.id, id);
  return {};
}

export function disconnect(request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (gm_[A-Za-z0-9_-]{43})$/)?.[1];
  if (!token) throw new RequestError(401, "Credencial MCP ausente.");
  registry().prepare("DELETE FROM mcp_connections WHERE hash = ?").run(digest(token));
  return {};
}
