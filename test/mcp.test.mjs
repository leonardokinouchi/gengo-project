import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { connect, gengoOrigin } from "../scripts/mcp-session.mjs";

test("local authorization times out without a callback", async () => {
  await assert.rejects(connect("http://localhost:3000", () => {}, 20), /esgotado/);
});

test("MCP accepts HTTP only for loopback", () => {
  assert.throws(() => gengoOrigin("http://example.test"));
  assert.equal(gengoOrigin("https://example.test/"), "https://example.test");
});

test("MCP routes dictionary and generation calls without external services", async (t) => {
  const token = "gm_" + randomBytes(32).toString("base64url");
  const api = createServer(async (req, res) => {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://localhost");
    res.end(JSON.stringify({
      path: url.pathname, q: url.searchParams.get("q"), body: body && JSON.parse(body),
      authenticated: !req.headers.cookie && req.headers.authorization === "Bearer " + token,
    }));
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => api.close());
  const client = new Client({ name: "gengo-test", version: "1" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["scripts/gengo-mcp.mjs"],
    env: { GENGO_MCP_URL: "http://127.0.0.1:" + api.address().port, GENGO_MCP_TOKEN: token },
  }));
  for (const [name, args, path] of [
    ["dictionary", { language: "ja", query: "買って" }, "/api/dictionary/japanese/search"],
    ["dictionary", { language: "zh", query: "水" }, "/api/dictionary/search"],
    ["generate_grammar", { language: "zh", topics: ["吗"] }, "/api/ai/generate-grammar"],
    ["generate_phrases", { language: "ja", words: [{ script: "猫" }] }, "/api/ai/generate-phrases"],
  ]) {
    const response = await client.callTool({ name, arguments: args });
    const result = JSON.parse(response.content[0].text);
    assert.equal(result.authenticated, true);
    assert.equal(result.path, path);
    if (name === "dictionary") assert.equal(result.q, args.query);
    else assert.deepEqual(result.body, args);
  }
});
