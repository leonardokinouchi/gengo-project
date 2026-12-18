import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

export async function testChatGptOAuth(origin, cookie) {
  const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
  const resource = origin + "/mcp";
  const metadataResponse = await fetch(origin + "/.well-known/oauth-authorization-server");
  assert.equal(metadataResponse.status, 200);
  const metadata = await metadataResponse.json();
  const protectedResource = await fetch(origin + "/.well-known/oauth-protected-resource/mcp");
  assert.equal(protectedResource.status, 200);
  assert.deepEqual((await protectedResource.json()).authorization_servers, [metadata.issuer]);
  assert.equal(metadata.issuer, origin);
  assert.equal(metadata.authorization_response_iss_parameter_supported, true);

  const postJson = (url, body, headers) => fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  const register = (redirectUri) => postJson(metadata.registration_endpoint, {
    redirect_uris: [redirectUri], token_endpoint_auth_method: "none", grant_types: ["authorization_code"],
  });
  assert.equal((await register(redirect + "?extra=1")).status, 400);
  assert.equal((await register(redirect.replace("chatgpt.com", "chatgpt.com.example.test"))).status, 400);
  const registration = await register(redirect);
  assert.equal(registration.status, 201);
  const { client_id } = await registration.json();
  const verifier = randomBytes(32).toString("base64url");
  const params = new URLSearchParams({
    client_id, redirect_uri: redirect, resource, scope: "gengo:study", state: "chatgpt-smoke",
    response_type: "code", code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const start = (params) => fetch(metadata.authorization_endpoint + "?" + params, { redirect: "manual" });
  const mismatched = new URLSearchParams(params);
  mismatched.set("redirect_uri", "http://127.0.0.1:8888/callback");
  assert.equal((await start(mismatched)).status, 400);

  const consent = async (action) => {
    const authorization = await start(params);
    assert.equal(authorization.status, 303);
    const oauth = new URL(authorization.headers.get("location")).searchParams.get("oauth");
    const response = await postJson(origin + "/api/mcp", { action, accountId: "owner", oauth }, { Origin: origin, cookie });
    assert.equal(response.status, 200);
    const callback = new URL((await response.json()).callback);
    assert.equal(callback.origin + callback.pathname, redirect);
    assert.equal(callback.searchParams.get("iss"), metadata.issuer);
    assert.equal(callback.searchParams.get("state"), params.get("state"));
    return callback.searchParams;
  };
  const denial = await consent("deny-oauth");
  assert.equal(denial.get("error"), "access_denied");
  assert.equal(denial.has("code"), false);
  const approval = await consent("approve-oauth");
  const code = approval.get("code");
  assert.ok(code);
  const redeem = (code_verifier) => fetch(metadata.token_endpoint, {
    method: "POST", body: new URLSearchParams({
      grant_type: "authorization_code", client_id, redirect_uri: redirect, resource, code, code_verifier,
    }),
  });
  assert.equal((await redeem(randomBytes(32).toString("base64url"))).status, 400);
  const response = await redeem(verifier);
  assert.equal(response.status, 200);
  const { access_token, scope } = await response.json();
  assert.ok(access_token);
  assert.equal(scope, "gengo:study");
  assert.equal((await redeem(verifier)).status, 400);
  const tools = await postJson(resource, { jsonrpc: "2.0", id: 1, method: "tools/list" }, {
    Authorization: "Bearer " + access_token, Accept: "application/json, text/event-stream",
  });
  assert.equal(tools.status, 200);
  assert.ok((await tools.json()).result.tools.some(({ name }) => name === "overview"));
  console.log("ChatGPT OAuth registration, approval, denial and authenticated discovery passed");
}

export async function testCodexOAuth(origin, cookie, temp) {
  const home = resolve(temp, "codex-oauth");
  await mkdir(home);
  await writeFile(resolve(home, "config.toml"), '[mcp_servers.gengo_oauth]\nurl = "' + origin + '/mcp"\n');
  const env = { ...process.env, CODEX_HOME: home };
  const prefix = process.platform === "win32" && process.arch === "x64" ? [
    resolve("node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe"),
  ] : [process.execPath, resolve("node_modules/@openai/codex/bin/codex.js")];
  const codex = (...args) => spawn(prefix[0], [...prefix.slice(1), ...args], {
    cwd: tmpdir(), env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
  });
  const login = codex("mcp", "login", "gengo_oauth");
  const done = once(login, "exit");
  let diagnostics = "";
  login.stderr.on("data", (chunk) => { diagnostics += chunk; });
  const timer = setTimeout(() => login.kill(), 20000);
  let approved = false;
  try {
    for await (const line of createInterface({ input: login.stdout })) {
      const url = line.match(/https?:\/\/\S+/)?.[0];
      if (!url?.startsWith(origin + "/oauth/authorize?")) continue;
      const start = await fetch(url, { redirect: "manual" });
      assert.equal(start.status, 303);
      const invalidRedirect = new URL(url);
      invalidRedirect.searchParams.set("redirect_uri", "https://other.example/callback");
      assert.equal((await fetch(invalidRedirect, { redirect: "manual" })).status, 400);
      const invalidResource = new URL(url);
      invalidResource.searchParams.set("resource", origin + "/other");
      assert.equal((await fetch(invalidResource, { redirect: "manual" })).status, 400);
      const oauth = new URL(start.headers.get("location")).searchParams.get("oauth");
      const consent = (headers) => fetch(origin + "/api/mcp", {
        method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "approve-oauth", accountId: "owner", oauth }),
      });
      assert.equal((await consent({})).status, 401);
      if (process.argv.includes("--browser")) {
        const { chromium } = await import("@playwright/test");
        const browser = await chromium.launch({ channel: process.env.GENGO_BROWSER || "chrome" });
        try {
          const context = await browser.newContext();
          await context.addCookies([{ name: "gengo_session", value: cookie.split("=")[1], url: origin, httpOnly: true }]);
          const page = await context.newPage();
          await page.goto(start.headers.get("location"));
          const callback = new URL(url).searchParams.get("redirect_uri");
          const completed = page.waitForResponse((response) => response.url().startsWith(callback + "?"));
          await page.getByRole("button", { name: "Autorizar agente" }).click();
          assert.ok((await completed).status() < 400);
        } finally {
          await browser.close();
        }
      } else {
        const response = await consent({ cookie });
        assert.equal(response.status, 200);
        const { callback } = await response.json();
        const browser = await fetch(callback, { redirect: "manual" });
        assert.ok(browser.status < 400);
      }
      assert.equal((await consent({ cookie })).status, 400);
      approved = true;
    }
    assert.equal((await done)[0], 0, diagnostics.replace(/https?:\/\/\S+/g, "[URL]"));
    assert.ok(approved);
  } finally {
    clearTimeout(timer);
    if (login.exitCode === null) login.kill();
  }

  const app = codex("app-server");
  const replies = new Map();
  let nextId = 0;
  const send = (message) => app.stdin.write(JSON.stringify(message) + "\n");
  const call = (method, params) => {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      replies.set(id, { resolve, reject });
      send({ id, method, params });
    });
  };
  createInterface({ input: app.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    const pending = replies.get(message.id);
    if (!pending || message.method) return;
    replies.delete(message.id);
    if (message.error) pending.reject(new Error(message.error.message));
    else pending.resolve(message.result);
  });
  app.stderr.resume();
  app.once("exit", () => {
    for (const pending of replies.values()) pending.reject(new Error("Codex app-server encerrou."));
  });
  const timeout = setTimeout(() => app.kill(), 20000);
  try {
    await call("initialize", { clientInfo: { name: "gengo_oauth_smoke", version: "1" }, capabilities: { experimentalApi: true } });
    send({ method: "initialized" });
    const { thread } = await call("thread/start", { cwd: home, ephemeral: true, sandbox: "read-only" });
    const { data } = await call("mcpServerStatus/list", { threadId: thread.id, serverName: "gengo_oauth" });
    const server = data.find(({ name }) => name === "gengo_oauth");
    assert.equal(Object.keys(server?.tools || {}).length, 15);
    const overview = await call("mcpServer/tool/call", {
      threadId: thread.id, server: "gengo_oauth", tool: "overview", arguments: { language: "ja", limit: 1 },
    });
    assert.ok(!overview.isError && JSON.parse(overview.content[0].text).counts);
    console.log("Codex OAuth login, 15 tools and authenticated overview passed");
  } finally {
    clearTimeout(timeout);
    const stopped = once(app, "exit");
    if (app.exitCode === null && app.signalCode === null) {
      app.stdin.end();
      const force = setTimeout(() => app.kill(), 3000);
      try { await stopped; } finally { clearTimeout(force); }
    }
  }
}
