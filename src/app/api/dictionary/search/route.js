import { protectedRoute } from "@/lib/accounts";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DICTIONARY_URLS = [
  "https://raw.githubusercontent.com/ueda-keisuke/CC-CEDICT-MeCab/master/cedict_ts.u8",
  "https://raw.githubusercontent.com/ekg/chinese-dictionary/master/cedict_ts.u8",
];

const CACHE_TTL_MS = 1000 * 60 * 60 * 12;
const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 100;

const dictionaryCache = {
  loadedAt: 0,
  source: null,
  entries: [],
  loadingPromise: null,
};

function normalizeText(value) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[0-9]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePinyinSyllable(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/ü/g, "v")
    .replace(/u:/g, "v")
    .replace(/[0-9]/g, "")
    .replace(/[^a-zv]/g, "")
    .trim();
}

function normalizePinyinSequence(value) {
  return String(value || "")
    .split(/\s+/)
    .map(normalizePinyinSyllable)
    .filter(Boolean);
}

function parsePinyinSyllableWithTone(value) {
  const raw = String(value || "")
    .toLowerCase()
    .replace(/ü/g, "v")
    .replace(/u:/g, "v")
    .trim();

  const match = raw.match(/^([a-zv]+)([1-5])?$/);
  if (!match) return null;
  return {
    base: normalizePinyinSyllable(match[1]),
    tone: match[2] ? Number(match[2]) : null,
  };
}

function parsePinyinSequenceWithTone(value) {
  return String(value || "")
    .split(/\s+/)
    .map(parsePinyinSyllableWithTone)
    .filter(Boolean);
}

function prettifyPinyin(text) {
  return text.replace(/v/g, "u:");
}

function parseCedict(rawText) {
  const lines = rawText.split("\n");
  const entries = [];
  const unique = new Set();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = trimmed.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/$/);
    if (!match) continue;

    const traditional = match[1];
    const simplified = match[2];
    const pinyinNumber = match[3];
    const definitions = match[4].split("/").filter(Boolean);
    const primaryMeaning = definitions[0] || "";
    const key = `${simplified}|${pinyinNumber}|${primaryMeaning}`;

    if (unique.has(key)) continue;
    unique.add(key);

    entries.push({
      simplified,
      traditional,
      pinyin: prettifyPinyin(pinyinNumber),
      pinyinNumber,
      pinyinSyllables: normalizePinyinSequence(pinyinNumber),
      pinyinSyllablesWithTone: parsePinyinSequenceWithTone(pinyinNumber),
      meanings: definitions.slice(0, 3),
      normalizedPinyin: normalizeText(pinyinNumber),
      normalizedMeanings: normalizeText(definitions.join(" ")),
    });
  }

  return entries;
}

async function fetchDictionaryText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Falha ao buscar dicionario em ${url}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function loadDictionary() {
  const stillValid =
    dictionaryCache.entries.length > 0 &&
    Date.now() - dictionaryCache.loadedAt < CACHE_TTL_MS;

  if (stillValid) {
    return dictionaryCache;
  }

  if (dictionaryCache.loadingPromise) {
    await dictionaryCache.loadingPromise;
    return dictionaryCache;
  }

  dictionaryCache.loadingPromise = (async () => {
    let lastError = null;

    for (const url of DICTIONARY_URLS) {
      try {
        const rawText = await fetchDictionaryText(url);
        const entries = parseCedict(rawText);

        if (entries.length === 0) {
          throw new Error(`Dicionario vazio em ${url}`);
        }

        dictionaryCache.entries = entries;
        dictionaryCache.loadedAt = Date.now();
        dictionaryCache.source = url;
        return;
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error("Nao foi possivel carregar o dicionario publico.");
  })();

  try {
    await dictionaryCache.loadingPromise;
  } finally {
    dictionaryCache.loadingPromise = null;
  }

  return dictionaryCache;
}

function scoreEntry(entry, query, queryNormalized) {
  const hanziExact = entry.simplified === query || entry.traditional === query;
  const hanziStarts =
    entry.simplified.startsWith(query) || entry.traditional.startsWith(query);
  const hanziContains =
    entry.simplified.includes(query) || entry.traditional.includes(query);
  const pinyinStarts = entry.normalizedPinyin.startsWith(queryNormalized);
  const pinyinContains = entry.normalizedPinyin.includes(queryNormalized);
  const meaningContains = entry.normalizedMeanings.includes(queryNormalized);

  if (hanziExact) return 0;
  if (hanziStarts) return 1;
  if (hanziContains) return 2;
  if (pinyinStarts) return 3;
  if (pinyinContains) return 4;
  if (meaningContains) return 5;
  return 99;
}

function containsExactSyllableSequence(entrySyllables, querySyllables) {
  if (querySyllables.length === 0) return false;
  if (querySyllables.length > entrySyllables.length) return false;

  for (let start = 0; start <= entrySyllables.length - querySyllables.length; start += 1) {
    let allMatch = true;
    for (let i = 0; i < querySyllables.length; i += 1) {
      if (entrySyllables[start + i] !== querySyllables[i]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }

  return false;
}

function containsExactSyllableSequenceWithTone(entrySyllables, querySyllables) {
  if (querySyllables.length === 0) return false;
  if (querySyllables.length > entrySyllables.length) return false;

  for (let start = 0; start <= entrySyllables.length - querySyllables.length; start += 1) {
    let allMatch = true;
    for (let i = 0; i < querySyllables.length; i += 1) {
      const entry = entrySyllables[start + i];
      const query = querySyllables[i];

      if (!entry || !query || entry.base !== query.base) {
        allMatch = false;
        break;
      }

      if (query.tone !== null && entry.tone !== query.tone) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }

  return false;
}

function searchEntries(entries, query, limit) {
  const safeQuery = String(query || "").trim();
  if (!safeQuery) return [];
  const queryNormalized = normalizeText(safeQuery);
  const isLatinQuery = /^[a-zA-Z0-9:\s]+$/.test(safeQuery);
  const queryPinyinSyllables = normalizePinyinSequence(safeQuery);
  const queryPinyinSyllablesWithTone = parsePinyinSequenceWithTone(safeQuery);
  const queryHasTone = /[1-5]/.test(safeQuery);

  const matches = [];
  for (const entry of entries) {
    if (isLatinQuery && queryPinyinSyllables.length > 0) {
      const hasExactPinyin = queryHasTone
        ? containsExactSyllableSequenceWithTone(
            entry.pinyinSyllablesWithTone || [],
            queryPinyinSyllablesWithTone
          )
        : containsExactSyllableSequence(entry.pinyinSyllables || [], queryPinyinSyllables);
      if (hasExactPinyin) {
        matches.push({ entry, score: 0 });
      }
      continue;
    }

    const score = scoreEntry(entry, safeQuery, queryNormalized);
    if (score === 99) continue;
    matches.push({ entry, score });
  }

  return matches
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.entry.simplified.length !== b.entry.simplified.length) {
        return a.entry.simplified.length - b.entry.simplified.length;
      }
      return a.entry.simplified.localeCompare(b.entry.simplified);
    })
    .slice(0, limit)
    .map(({ entry }) => ({
      hanzi: entry.simplified,
      traditional: entry.traditional,
      pinyin: entry.pinyin,
      translation: entry.meanings.join("; "),
      meanings: entry.meanings,
    }));
}

async function searchDictionary(request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") || "";
    const shouldWarm = searchParams.get("warm") === "1";
    const requestedLimit = Number(searchParams.get("limit") || DEFAULT_SEARCH_LIMIT);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;

    if (query.trim().length < 1 && !shouldWarm) {
      return NextResponse.json({ ok: true, query, results: [] });
    }

    const cache = await loadDictionary();
    const results = searchEntries(cache.entries, query, limit);

    return NextResponse.json({
      ok: true,
      query,
      limit,
      results,
      source: "CC-CEDICT",
      attribution:
        "Data from CC-CEDICT (CC BY-SA 3.0), via public mirrors on GitHub.",
      loadedAt: cache.loadedAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        query: new URL(request.url).searchParams.get("q") || "",
        results: [],
        message: "Falha ao consultar dicionario publico.",
        detail: String(error),
      },
      { status: 500 }
    );
  }
}

export const GET = protectedRoute(searchDictionary);
