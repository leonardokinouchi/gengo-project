import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanWiktionaryText,
  clearJapaneseWiktionaryCache,
  extractWiktionaryReference,
  lookupJapaneseWiktionary,
  parseWiktionaryEntry,
} from "../src/lib/japanese-wiktionary.mjs";

const referencePage = `
=={{ja}}==
===和語の漢字表記===
'''[[晴]]る'''
#'''[[はる#動詞:晴る・霽る|はる]]'''　参照
`;

const classicalPage = `
=={{L|ojp}}==
==={{verb}}:張る===
#一面に広げる。
==={{verb}}:晴る・霽る===
'''{{PAGENAME}}'''【[[晴]]る・[[霽]]る】
#{{おくりがな2|晴|は|れる|はれる}}。
#{{おくりがな2|広|ひろ|く|ひろい}}なる。
#（気持ちが）[[すっきり]]する。
{{古典日本語下二段活用|は|る}}
===={{pron}}====
{{ojp-pron-verb-3-2|は|る|}}
==={{verb}}:墾る===
#開墾する。
`;

test("extracts a soft Wiktionary reference", () => {
  assert.equal(extractWiktionaryReference(referencePage), "はる");
});

test("parses the matching classical section and modern form", () => {
  const entry = parseWiktionaryEntry({
    query: "晴る",
    pageTitle: "はる",
    pageId: 9321,
    wikitext: classicalPage,
  });

  assert.equal(entry.reading, "はる");
  assert.equal(entry.classical, true);
  assert.equal(entry.label, "forma literaria/classica");
  assert.deepEqual(entry.definitions, ["晴れる。", "広くなる。", "（気持ちが）すっきりする。"]);
  assert.ok(entry.candidateForms.includes("晴れる"));
});

test("cleans common Wiktionary markup", () => {
  const candidates = new Set();
  assert.equal(
    cleanWiktionaryText("{{おくりがな2|晴|は|れる|はれる}}。", candidates),
    "晴れる。"
  );
  assert.ok(candidates.has("晴れる"));
});

test("looks up an exact page, follows its reference and caches the result", async () => {
  clearJapaneseWiktionaryCache();
  let requestCount = 0;
  const fetchImpl = async (url) => {
    requestCount += 1;
    const requestUrl = new URL(url);
    const page = requestUrl.searchParams.get("page");

    if (page === "晴る") {
      return Response.json({ parse: { title: "晴る", pageid: 178465, wikitext: referencePage } });
    }
    return Response.json({ parse: { title: "はる", pageid: 9321, wikitext: classicalPage } });
  };

  const first = await lookupJapaneseWiktionary("晴る", { fetchImpl, now: 100 });
  const second = await lookupJapaneseWiktionary("晴る", { fetchImpl, now: 200 });

  assert.equal(first[0].candidateForms.includes("晴れる"), true);
  assert.deepEqual(second, first);
  assert.equal(requestCount, 2);
});
