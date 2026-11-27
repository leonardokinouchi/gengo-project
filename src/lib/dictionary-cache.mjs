import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;
const MAX_RESULTS = 256;

export function createDictionaryLoader({ directory, filename, urls, parse, fetchSource = fetch }) {
  const file = path.join(directory, filename);
  let snapshot;
  let firstLoad;
  let refreshing;
  let refreshAfter = 0;

  function accept(dictionary, loadedAt, source) {
    if (!dictionary.entries.length) throw new Error("O dicionário retornou um arquivo vazio.");
    return { ...dictionary, loadedAt, source, searches: new Map() };
  }

  async function save(buffer) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(directory, `${filename}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, buffer, { flag: "wx", mode: 0o600 });
      await rename(temporary, file);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }

  async function download() {
    let failure;
    for (const source of urls) {
      try {
        const response = await fetchSource(source, { cache: "no-store", signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`Fonte do dicionário retornou HTTP ${response.status}.`);
        const buffer = Buffer.from(await response.arrayBuffer());
        const next = accept(await parse(buffer), Date.now(), source);
        try {
          await save(buffer);
        } catch (error) {
          console.warn("Não foi possível persistir o dicionário", filename, error.code);
        }
        snapshot = next;
        return snapshot;
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }

  async function initialLoad() {
    try {
      const [buffer, info] = await Promise.all([readFile(file), stat(file)]);
      snapshot = accept(await parse(buffer), info.mtimeMs, urls[0]);
      return snapshot;
    } catch (error) {
      if (error.code !== "ENOENT") console.warn("Cache de dicionário indisponível", filename, error.code || error.name);
      return download();
    }
  }

  return async () => {
    if (!snapshot) {
      firstLoad ||= initialLoad().finally(() => { firstLoad = undefined; });
      await firstLoad;
    }
    const now = Date.now();
    if (!refreshing && now > snapshot.loadedAt + MAX_AGE_MS && now > refreshAfter) {
      refreshAfter = now + RETRY_MS;
      refreshing = download()
        .catch((error) => console.warn("Mantendo o dicionário salvo", filename, error.code || error.name))
        .finally(() => { refreshing = undefined; });
    }
    return snapshot;
  };
}

export function cachedDictionaryQuery(snapshot, query, limit, search, ttl = Infinity) {
  const key = JSON.stringify([query, limit]);
  const cached = snapshot.searches.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = search();
  snapshot.searches.delete(key);
  if (snapshot.searches.size >= MAX_RESULTS) snapshot.searches.delete(snapshot.searches.keys().next().value);
  const entry = { value, expires: Date.now() + ttl };
  snapshot.searches.set(key, entry);
  if (value instanceof Promise) {
    value.catch(() => {
      if (snapshot.searches.get(key) === entry) snapshot.searches.delete(key);
    });
  }
  return value;
}
