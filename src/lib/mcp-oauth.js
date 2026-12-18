import { randomBytes, randomUUID } from "node:crypto";
import { registry, RequestError } from "@/lib/accounts";
import { authorize, exchange } from "@/lib/mcp-auth";

function invalid() {
  return new RequestError(400, "Solicitação OAuth inválida ou expirada.");
}

function loopback(uri) {
  if (typeof uri !== "string" || uri.length > 256) return false;
  try {
    const url = new URL(uri);
    return url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) &&
      +url.port >= 1024 && !url.username && !url.password && !url.search && !url.hash &&
      url.href === uri;
  } catch {
    return false;
  }
}

function allowedRedirect(uri) {
  return uri === "https://chatgpt.com/connector_platform_oauth_redirect" || loopback(uri);
}

export function registerClient(body) {
  const { redirect_uris: redirects, token_endpoint_auth_method: method, grant_types, response_types } = body ?? {};
  if (!Array.isArray(redirects) || redirects.length < 1 || redirects.length > 5 || !redirects.every(allowedRedirect) ||
      method !== "none" || (grant_types && (!Array.isArray(grant_types) || !grant_types.includes("authorization_code") ||
        grant_types.some((grant) => !["authorization_code", "refresh_token"].includes(grant)))) ||
      (response_types && JSON.stringify(response_types) !== '["code"]')) throw invalid();
  const id = randomUUID();
  const now = Date.now();
  const db = registry();
  db.prepare("INSERT INTO mcp_oauth_clients VALUES (?, ?, ?)").run(id, JSON.stringify(redirects), now);
  return {
    client_id: id, client_id_issued_at: Math.floor(now / 1000), redirect_uris: redirects,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"],
  };
}

export function beginOAuth(params, resource) {
  const { client_id, redirect_uri, code_challenge, code_challenge_method, state, response_type, scope } = params;
  if (typeof client_id !== "string" || !allowedRedirect(redirect_uri) ||
      response_type !== "code" || code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(code_challenge || "") ||
      typeof state !== "string" || !state || state.length > 512 ||
      (params.resource !== undefined && params.resource !== resource) || (scope && scope !== "gengo:study")) throw invalid();
  const db = registry();
  const client = db.prepare("SELECT redirects FROM mcp_oauth_clients WHERE id = ?").get(client_id);
  if (!client || !JSON.parse(client.redirects).includes(redirect_uri)) throw invalid();
  const id = randomBytes(32).toString("base64url");
  const now = Date.now();
  db.prepare("DELETE FROM mcp_oauth_pending WHERE expires <= ?").run(now);
  db.prepare("INSERT INTO mcp_oauth_pending VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, client_id, redirect_uri, code_challenge, state, resource, now + 600000);
  return id;
}

export function getPending(id) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  return registry().prepare("SELECT * FROM mcp_oauth_pending WHERE id = ? AND expires > ?").get(id, Date.now());
}

export function finishOAuth(account, body) {
  const db = registry();
  return db.transaction(() => {
    const pending = getPending(body.oauth);
    if (!pending || body.accountId !== account.id) throw invalid();
    db.prepare("DELETE FROM mcp_oauth_pending WHERE id = ?").run(pending.id);
    const callback = new URL(pending.redirect);
    callback.searchParams.set("state", pending.state);
    callback.searchParams.set("iss", pending.resource.slice(0, -"/mcp".length));
    if (body.action === "deny-oauth") callback.searchParams.set("error", "access_denied");
    else {
      const { code } = authorize(account, { ...pending, accountId: account.id }, {
        clientId: pending.client_id, resource: pending.resource,
      });
      callback.searchParams.set("code", code);
    }
    return { callback: callback.href };
  }).immediate();
}

export function redeemOAuth(params, resource) {
  if (params.grant_type !== "authorization_code" || !params.client_id ||
      (params.resource !== undefined && params.resource !== resource)) throw invalid();
  const { token, expires } = exchange({ code: params.code, verifier: params.code_verifier, redirect: params.redirect_uri },
    { clientId: params.client_id, resource });
  return { access_token: token, token_type: "Bearer", scope: "gengo:study", expires_in: Math.floor((expires - Date.now()) / 1000) };
}
