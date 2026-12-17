import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export async function testMcp(origin, session, cookie) {
  const endpoint = new URL("/mcp", origin);
  const authorization = "Bearer " + session;
  const probe = (headers) => fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const anonymous = await probe({});
  assert.equal(anonymous.status, 401);
  assert.match(anonymous.headers.get("www-authenticate"), /Bearer/);
  assert.equal((await probe({ cookie })).status, 401);
  assert.equal((await probe({ authorization: "Bearer invalid" })).status, 401);
  assert.equal((await probe({ authorization, origin: "https://other.example" })).status, 403);
  assert.equal((await fetch(endpoint, { headers: { authorization } })).status, 405);
  const http = await exercise(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { authorization } },
  }));
  console.log("Streamable HTTP passed", endpoint.href, http.length, "tools, authenticated overview and study flows");
  const stdio = await exercise(new StdioClientTransport({
    command: process.execPath, args: ["scripts/gengo-mcp.mjs"],
    env: { GENGO_MCP_URL: origin, GENGO_MCP_TOKEN: session },
  }));
  assert.deepEqual(stdio, http);
  console.log("MCP stdio parity passed");
}

async function exercise(transport) {
  const client = new Client({ name: "gengo-smoke", version: "1" });
  const call = async (name, args = {}, failure = false) => {
    const result = await client.callTool({ name, arguments: { language: "zh", ...args } });
    const text = result.content[0].text;
    assert.equal(Boolean(result.isError), failure, name + " " + text);
    return failure ? text : JSON.parse(text);
  };
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 15);
    assert.equal((await call("overview")).counts.words.total, 0);
    assert.equal((await call("review_queue")).total, 0);
    const values = { hanzi: "水", pinyin: "shuǐ", translation: "água" };
    const { id } = await call("save_words", values);
    assert.equal((await call("review_queue")).items[0].front, "水");
    const rating = { section: "words", id, reviewRevision: 0, difficulty: "again" };
    assert.equal((await call("rate_card", rating)).item.reviewRevision, 1);
    assert.match(await call("rate_card", rating, true), /outra sessão/);
    await call("rate_card", { ...rating, difficulty: "easy", reviewRevision: 1 });
    assert.equal((await call("review_queue")).total, 0);
    assert.equal((await call("save_words", { ...values, id, translation: "água doce" })).reviewRevision, 2);
    assert.equal((await call("list_cards", { section: "words", query: "doce" })).total, 1);
    const phrase = await call("save_phrases", { chinese: "喝水", pinyin: "hē shuǐ", translation: "beber água" });
    const grammar = await call("save_grammar", { title: "吗", explanation: "Pergunta", example: "好吗？" });
    assert.equal((await call("overview")).coverage.coveredWordsCount, 1);
    const song = { kind: "song", title: "Teste", content: "喝水" };
    const { item } = await call("save_text", song);
    await call("annotate_text", { textId: item.id, start: 0, end: 1, text: "喝", reading: "hē", translation: "beber" });
    await call("save_text", { ...song, id: item.id, artist: "Teste" });
    assert.equal((await call("list_texts", { id: item.id })).item.translations.length, 1);
    await call("delete_text", { id: item.id });
    for (const [section, card] of [["words", { id }], ["phrases", phrase], ["grammar", grammar]]) {
      await call("delete_card", { section, id: card.id });
    }
    const remaining = await call("list_cards", { section: "words" });
    assert.equal(remaining.total, 1);
    await call("delete_card", { section: "words", id: remaining.items[0].id });
    return tools;
  } finally {
    await client.close();
  }
}
