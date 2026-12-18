import assert from "node:assert/strict";
import { testMcp } from "./mcp-smoke.mjs";
import { testChatGptOAuth } from "./oauth-smoke.mjs";
import { authRequest, connect } from "./mcp-session.mjs";
import Database from "better-sqlite3";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createInterface } from "node:readline";
import { once } from "node:events";

const directory = await mkdtemp(path.join(tmpdir(), "gengo-test-"));
const listener = createServer();
await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const ownerEmail = "owner@example.test";
const ownerCode = randomUUID();
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env: {
    ...process.env,
    GENGO_ORIGIN: origin,
    GENGO_DATA_DIR: directory,
    GENGO_OWNER_EMAIL: ownerEmail,
    GENGO_OWNER_SETUP_HASH: createHash("sha256").update(ownerCode).digest("hex"),
  },
  stdio: "inherit",
});

function request(route, { method = "GET", body, cookie, foreignOrigin, timeout = 5000 } = {}) {
  return fetch(origin + route, {
    method,
    redirect: "manual",
    headers: {
      ...(body ? { "Content-Type": "application/json", Origin: foreignOrigin || origin } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
}

const password = randomUUID();
const auth = (body, extra) => request("/api/auth", { method: "POST", body: { password, ...body }, ...extra });
async function credentials(email, mode, setupCode) {
  const result = await auth({ email, mode, setupCode });
  assert.equal(result.status, 200, await result.clone().text());
  const cookie = result.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /SameSite=lax/i);
  return cookie.split(";")[0];
}

try {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await request("/").then((response) => response.ok, () => false)) break;
    if (server.exitCode !== null || attempt === 49) throw new Error("Next.js did not start");
    await delay(200);
  }
  for (const route of ["/", "/cadastro", "/entrar"]) assert.equal((await request(route)).status, 200);
  const home = await (await request("/")).text();
  assert.match(home, /qualquer idioma/);
  assert.match(home, /href="https:\/\/github\.com\/leonardokinouchi\/gengo-project"/);
  assert.match(home, /href="\/cadastro"[^>]*>Começar grátis/);
  assert.match(home, /Idiomas disponíveis/);
  assert.match(home, /Japonês/);
  assert.match(home, /Mandarim/);
  assert.match(home, /rel="icon" href="\/favicon\.ico/);
  assert.equal((await request("/favicon.ico")).status, 200);
  for (const icon of (await (await request("/manifest.json")).json()).icons) {
    const response = await request(icon.src);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
  }
  assert.equal((await request("/japones")).headers.get("location"), "/entrar");
  for (const route of ["/api/study-data", "/api/texts?language=ja", "/api/songs?language=ja", "/api/dictionary/japanese/search"]) {
    assert.equal((await request(route)).status, 401);
  }
  assert.equal((await auth({ email: ownerEmail, mode: "register" })).status, 403);
  assert.equal((await auth({ email: ownerEmail, mode: "register", setupCode: ownerCode }, { foreignOrigin: "https://other.example" })).status, 403);
  const owner = await credentials(ownerEmail, "register", ownerCode);
  const free = await credentials("free@example.test", "register");
  const signedInHome = await (await request("/", { cookie: free })).text();
  assert.match(signedInHome, /href="#idiomas"[^>]*>Escolher idioma/);
  for (const route of ["/japones", "/mandarim"]) {
    assert.ok(signedInHome.includes(`href="${route}"`));
  }
  assert.ok(/Plano (?:<!-- -->)?Pro/.test(await (await request("/japones", { cookie: owner })).text()));
  assert.ok(/Plano (?:<!-- -->)?Free/.test(await (await request("/mandarim", { cookie: free })).text()));

  if (process.env.GENGO_TEST_CODEX === "1") {
    const response = await request("/api/ai/generate-phrases", {
      method: "POST",
      body: { language: "ja", count: 1, words: [{ script: "食べる", translation: "comer" }] },
      cookie: owner,
      timeout: 75000,
    });
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json();
    const phrase = result.results?.[0]?.phrases?.[0];
    assert.equal(result.ok, true);
    assert.match(phrase?.script || "", /食べ/);
    assert.ok(phrase?.reading?.trim());
    assert.ok(phrase?.translation?.trim());
    console.log("Codex phrase:", phrase.script, "—", phrase.translation);
  }

  const change = (id) => ({ section: "words", id, values: { hanzi: "買う", pinyin: "かう", translation: "Comprar" } });
  const update = (cookie, changes) => request("/api/study-data", { method: "PUT", cookie, body: { language: "ja", changes } });
  assert.equal((await update(owner, [change("private-id")])).status, 200);
  const freeData = await (await request("/api/study-data?language=ja", { cookie: free })).json();
  assert.deepEqual(freeData.data.words, []);
  const review = (cookie, eventId, reviewRevision) => request("/api/reviews", {
    method: "POST", cookie, body: { section: "words", id: "private-id", difficulty: "good", language: "ja", eventId, reviewRevision },
  });
  const event = randomUUID();
  assert.equal((await review(free, event, 0)).status, 404);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await review(owner, event, 0);
    assert.equal(result.status, 200, await result.clone().text());
    assert.equal((await result.json()).item.reviewRevision, 1);
  }
  assert.equal((await review(owner, randomUUID(), 0)).status, 409);
  assert.equal((await update(free, Array.from({ length: 200 }, (_, i) => change("free-" + i)))).status, 200);
  assert.equal((await update(free, [change("above-limit")])).status, 409);
  assert.equal((await update(owner, Array.from({ length: 201 }, (_, i) => change("pro-" + i)))).status, 200);
  assert.equal((await auth({ mode: "logout" }, { cookie: owner })).status, 200);
  assert.equal((await request("/api/study-data", { cookie: owner })).status, 401);
  const webSession = await credentials(ownerEmail, "login");
  const authorize = (body, cookie = webSession) => request("/api/mcp", {
    method: "POST", cookie, body: { ...body, action: "authorize", accountId: "owner" },
  });
  const agentData = (token) => fetch(origin + "/api/study-data", { headers: { Authorization: "Bearer " + token } });
  const db = new Database(path.join(directory, "accounts.sqlite3"));
  try {
    const verifier = randomBytes(32).toString("base64url");
    const params = {
      redirect: origin + "/callback", state: randomBytes(32).toString("base64url"),
      challenge: createHash("sha256").update(verifier).digest("base64url"),
    };
    const redeem = (code, overrides) => authRequest(origin, {
      action: "exchange", code, verifier, redirect: params.redirect, ...overrides,
    });
    const expired = await (await authorize(params)).json();
    assert.ok(expired.code);
    db.prepare("UPDATE mcp_codes SET expires = 0").run();
    await assert.rejects(redeem(expired.code), /Código inválido/);
    const issued = await (await authorize(params)).json();
    await assert.rejects(redeem(issued.code, { verifier: params.state }), /Código inválido/);
    await assert.rejects(redeem(issued.code, { redirect: origin + "/other" }), /Código inválido/);
    const dedicated = await redeem(issued.code);
    await assert.rejects(redeem(issued.code), /Código inválido/);
    assert.equal((await agentData(dedicated.token)).status, 200);
    await authRequest(origin, { action: "disconnect" }, dedicated.token);
    assert.equal((await agentData(dedicated.token)).status, 401);
    const mcpStatus = async (token) => (await fetch(origin + "/mcp", {
      method: "POST", headers: { Authorization: "Bearer " + token },
    })).status;
    assert.equal(await mcpStatus(dedicated.token), 401);
    // Exercise the CLI and credential file with an isolated home, without opening a real browser profile.
    const env = { ...process.env, HOME: directory, USERPROFILE: directory, GENGO_MCP_TOKEN: "" };
    const cli = (...args) => spawn(process.execPath, ["scripts/mcp-session.mjs", ...args], {
      env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
    });
    const login = cli(origin, "--no-open");
    const finished = once(login, "exit");
    try {
      for await (const line of createInterface({ input: login.stdout })) {
        if (!line.includes(origin + "/conexoes?")) continue;
        const url = new URL(line.slice(line.indexOf(origin)));
        const params = Object.fromEntries(url.searchParams);
        const { code } = await (await authorize(params)).json();
        assert.ok(code);
        await fetch(params.redirect + "?" + new URLSearchParams({ state: params.state, code }));
      }
      assert.equal((await finished)[0], 0);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mcp_connections").get().n, 1);
      const check = spawn(process.execPath, ["scripts/mcp-check.mjs"], { env, windowsHide: true, stdio: "inherit" });
      assert.equal((await once(check, "exit"))[0], 0);
      assert.equal((await once(cli("logout"), "exit"))[0], 0);
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mcp_connections").get().n, 0);
    } finally {
      if (login.exitCode === null) login.kill();
    }
    const grant = await connect(origin, async (url) => {
      const params = Object.fromEntries(new URL(url).searchParams);
      assert.equal((await authorize(params, null)).status, 401);
      assert.equal((await authorize(params, free)).status, 400);
      assert.equal((await authorize({ ...params, redirect: origin + "/other" })).status, 400);
      const { code } = await (await authorize(params)).json();
      assert.ok(code);
      const callback = new URL(params.redirect);
      callback.searchParams.set("code", code);
      assert.equal((await fetch(callback)).status, 400);
      callback.searchParams.set("state", params.state);
      assert.equal((await fetch(callback)).status, 200);
    });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mcp_codes").get().n, 0);
    await testMcp(origin, grant.token, webSession);
    db.prepare("UPDATE mcp_connections SET expires = 0").run();
    assert.equal((await agentData(grant.token)).status, 401);
    assert.equal(await mcpStatus(grant.token), 401);
    await authRequest(origin, { action: "disconnect" }, grant.token);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mcp_connections").get().n, 0);
    assert.equal((await request("/api/study-data", { cookie: webSession })).status, 200);
  } finally {
    db.close();
  }
  if (process.argv.includes("--browser")) {
    const { testBrowser } = await import("./browser-smoke.mjs");
    await testBrowser(origin);
  }
  await testChatGptOAuth(origin, webSession);
  if (process.argv.includes("--codex-oauth")) {
    const { testCodexOAuth } = await import("./oauth-smoke.mjs");
    await testCodexOAuth(origin, webSession, directory);
  }
  console.log("Production smoke test passed: auth, isolation, quotas and review retries.");
} finally {
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await exited;
  }
  await rm(directory, { recursive: true, force: true, maxRetries: 5 });
}
