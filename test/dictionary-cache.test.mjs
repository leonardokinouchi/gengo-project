import assert from "node:assert/strict";
import { mkdtemp, readFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { cachedDictionaryQuery, createDictionaryLoader } from "../src/lib/dictionary-cache.mjs";

test("persiste uma cópia válida e a reutiliza em outro processo lógico", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "gengo-dictionary-"));
  t.after(async () => (await import("node:fs/promises")).rm(directory, { recursive: true, force: true }));
  const filename = "dictionary.txt";
  let downloads = 0;
  const options = {
    directory,
    filename,
    urls: ["https://dictionary.example.test"],
    parse: (bytes) => ({ entries: bytes.toString().split("\n").filter(Boolean) }),
    fetchSource: async () => {
      downloads++;
      return new Response("entrada de teste");
    },
  };

  const load = createDictionaryLoader(options);
  const [first, second] = await Promise.all([load(), load()]);
  assert.equal(first, second);
  assert.equal(downloads, 1);
  assert.equal(await readFile(path.join(directory, filename), "utf8"), "entrada de teste");
  const restarted = createDictionaryLoader(options);
  assert.deepEqual((await restarted()).entries, first.entries);
  assert.equal(downloads, 1);

  const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
  await utimes(path.join(directory, filename), yesterday, yesterday);
  let finishRefresh;
  const response = new Promise((resolve) => { finishRefresh = resolve; });
  const stale = createDictionaryLoader({ ...options, fetchSource: () => response });
  assert.deepEqual((await stale()).entries, first.entries);
  finishRefresh(new Response("", { status: 503 }));
  assert.deepEqual((await stale()).entries, first.entries);
});

test("reaproveita buscas idênticas no mesmo snapshot", async () => {
  const snapshot = { searches: new Map() };
  let calls = 0;
  const search = async () => { calls++; return ["resultado"]; };
  assert.equal(cachedDictionaryQuery(snapshot, "ai", 12, search), cachedDictionaryQuery(snapshot, "ai", 12, search));
  assert.deepEqual(await cachedDictionaryQuery(snapshot, "ai", 50, search), ["resultado"]);
  assert.equal(calls, 2);
});
