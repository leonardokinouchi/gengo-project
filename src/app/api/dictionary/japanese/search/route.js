import { protectedRoute } from "@/lib/accounts";
import { gunzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import {
  deinflectJapanese,
  matchesRequiredPartOfSpeech,
} from "@/lib/japanese-deinflector.mjs";
import {
  JAPANESE_WIKTIONARY_ATTRIBUTION,
  lookupJapaneseWiktionary,
} from "@/lib/japanese-wiktionary.mjs";

export const dynamic = "force-dynamic";

const DICTIONARY_URLS = ["https://www.edrdg.org/pub/Nihongo/JMdict_e.gz"];

const CACHE_TTL_MS = 1000 * 60 * 60 * 12;
const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 100;

const XML_ENTITY_MAP = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

const dictionaryCache = {
  loadedAt: 0,
  source: null,
  entries: [],
  exactIndex: new Map(),
  loadingPromise: null,
};

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function katakanaToHiragana(value) {
  return Array.from(String(value || ""))
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code >= 0x30a1 && code <= 0x30f6) {
        return String.fromCharCode(code - 0x60);
      }
      return char;
    })
    .join("");
}

function normalizeKana(value) {
  return katakanaToHiragana(String(value || "").normalize("NFKC"))
    .replace(/\s+/g, "")
    .trim();
}

function decodeXmlEntities(value) {
  return String(value || "").replace(
    /&(?:amp|lt|gt|quot|apos|#x[0-9a-fA-F]+|#\d+);/g,
    (entity) => {
      if (XML_ENTITY_MAP[entity]) {
        return XML_ENTITY_MAP[entity];
      }

      if (entity.startsWith("&#x")) {
        return String.fromCodePoint(Number.parseInt(entity.slice(3, -1), 16));
      }

      if (entity.startsWith("&#")) {
        return String.fromCodePoint(Number.parseInt(entity.slice(2, -1), 10));
      }

      return entity;
    }
  );
}

function getTagValues(block, tagName) {
  const pattern = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, "g");
  const values = [];
  let match = pattern.exec(block);

  while (match) {
    values.push(decodeXmlEntities(match[1].trim()));
    match = pattern.exec(block);
  }

  return values;
}

function getFirstTagValue(block, tagName) {
  return getTagValues(block, tagName)[0] || "";
}

function normalizeEntityCode(value) {
  const match = String(value || "").trim().match(/^&([^;]+);$/);
  return match ? match[1] : String(value || "").trim();
}

function kanaToRomaji(value) {
  const base = normalizeKana(value);
  if (!base) return "";

  const digraphs = {
    "\u304d\u3083": "kya",
    "\u304d\u3085": "kyu",
    "\u304d\u3087": "kyo",
    "\u304e\u3083": "gya",
    "\u304e\u3085": "gyu",
    "\u304e\u3087": "gyo",
    "\u3057\u3083": "sha",
    "\u3057\u3085": "shu",
    "\u3057\u3087": "sho",
    "\u3058\u3083": "ja",
    "\u3058\u3085": "ju",
    "\u3058\u3087": "jo",
    "\u3061\u3083": "cha",
    "\u3061\u3085": "chu",
    "\u3061\u3087": "cho",
    "\u306b\u3083": "nya",
    "\u306b\u3085": "nyu",
    "\u306b\u3087": "nyo",
    "\u3072\u3083": "hya",
    "\u3072\u3085": "hyu",
    "\u3072\u3087": "hyo",
    "\u3073\u3083": "bya",
    "\u3073\u3085": "byu",
    "\u3073\u3087": "byo",
    "\u3074\u3083": "pya",
    "\u3074\u3085": "pyu",
    "\u3074\u3087": "pyo",
    "\u307f\u3083": "mya",
    "\u307f\u3085": "myu",
    "\u307f\u3087": "myo",
    "\u308a\u3083": "rya",
    "\u308a\u3085": "ryu",
    "\u308a\u3087": "ryo",
    "\u3075\u3041": "fa",
    "\u3075\u3043": "fi",
    "\u3075\u3047": "fe",
    "\u3075\u3049": "fo",
    "\u3066\u3043": "ti",
    "\u3067\u3043": "di",
    "\u3068\u3045": "tu",
    "\u3069\u3045": "du",
    "\u3061\u3047": "che",
    "\u3057\u3047": "she",
    "\u3058\u3047": "je",
    "\u3064\u3041": "tsa",
    "\u3064\u3043": "tsi",
    "\u3064\u3047": "tse",
    "\u3064\u3049": "tso",
    "\u3046\u3041": "wa",
    "\u3046\u3043": "wi",
    "\u3046\u3047": "we",
    "\u3046\u3049": "wo",
    "\u304f\u3041": "kwa",
    "\u3050\u3041": "gwa",
  };

  const singles = {
    "\u3042": "a",
    "\u3044": "i",
    "\u3046": "u",
    "\u3048": "e",
    "\u304a": "o",
    "\u304b": "ka",
    "\u304d": "ki",
    "\u304f": "ku",
    "\u3051": "ke",
    "\u3053": "ko",
    "\u304c": "ga",
    "\u304e": "gi",
    "\u3050": "gu",
    "\u3052": "ge",
    "\u3054": "go",
    "\u3055": "sa",
    "\u3057": "shi",
    "\u3059": "su",
    "\u305b": "se",
    "\u305d": "so",
    "\u3056": "za",
    "\u3058": "ji",
    "\u305a": "zu",
    "\u305c": "ze",
    "\u305e": "zo",
    "\u305f": "ta",
    "\u3061": "chi",
    "\u3064": "tsu",
    "\u3066": "te",
    "\u3068": "to",
    "\u3060": "da",
    "\u3062": "ji",
    "\u3065": "zu",
    "\u3067": "de",
    "\u3069": "do",
    "\u306a": "na",
    "\u306b": "ni",
    "\u306c": "nu",
    "\u306d": "ne",
    "\u306e": "no",
    "\u306f": "ha",
    "\u3072": "hi",
    "\u3075": "fu",
    "\u3078": "he",
    "\u307b": "ho",
    "\u3070": "ba",
    "\u3073": "bi",
    "\u3076": "bu",
    "\u3079": "be",
    "\u307c": "bo",
    "\u3071": "pa",
    "\u3074": "pi",
    "\u3077": "pu",
    "\u307a": "pe",
    "\u307d": "po",
    "\u307e": "ma",
    "\u307f": "mi",
    "\u3080": "mu",
    "\u3081": "me",
    "\u3082": "mo",
    "\u3084": "ya",
    "\u3086": "yu",
    "\u3088": "yo",
    "\u3089": "ra",
    "\u308a": "ri",
    "\u308b": "ru",
    "\u308c": "re",
    "\u308d": "ro",
    "\u308f": "wa",
    "\u3092": "wo",
    "\u3093": "n",
    "\u3094": "vu",
    "\u3041": "a",
    "\u3043": "i",
    "\u3045": "u",
    "\u3047": "e",
    "\u3049": "o",
    "\u308e": "wa",
  };

  let result = "";

  for (let index = 0; index < base.length; index += 1) {
    const current = base[index];
    const next = base[index + 1] || "";
    const pair = `${current}${next}`;

    if (current === "\u3063") {
      const nextPair = digraphs[`${next}${base[index + 2] || ""}`];
      const nextRomaji = nextPair || singles[next] || "";
      if (nextRomaji) {
        result += nextRomaji[0];
      }
      continue;
    }

    if (current === "\u30fc") {
      const lastVowelMatch = result.match(/[aeiou]$/);
      if (lastVowelMatch) {
        result += lastVowelMatch[0];
      }
      continue;
    }

    if (digraphs[pair]) {
      result += digraphs[pair];
      index += 1;
      continue;
    }

    result += singles[current] || current;
  }

  return normalizeText(result).replace(/[^a-z\s-]/g, "");
}

function parseJmdict(xmlText) {
  const entries = [];
  const unique = new Set();
  const entryPattern = /<entry>([\s\S]*?)<\/entry>/g;
  let match = entryPattern.exec(xmlText);

  while (match) {
    const block = match[1];
    const sequence = getFirstTagValue(block, "ent_seq");
    const kanjiVariants = [...new Set(getTagValues(block, "keb").filter(Boolean))];
    const kanaVariants = [...new Set(getTagValues(block, "reb").filter(Boolean))];
    const glosses = [...new Set(getTagValues(block, "gloss").filter(Boolean))];
    const partsOfSpeech = [...new Set(getTagValues(block, "pos").map(normalizeEntityCode).filter(Boolean))];
    const priorityTags = [...getTagValues(block, "ke_pri"), ...getTagValues(block, "re_pri")].filter(Boolean);

    if (kanaVariants.length === 0 || glosses.length === 0) {
      match = entryPattern.exec(xmlText);
      continue;
    }

    const primaryKanji = kanjiVariants[0] || "";
    const primaryKana = kanaVariants[0];
    const romajiVariants = [...new Set(kanaVariants.map(kanaToRomaji).filter(Boolean))];
    const meanings = glosses.slice(0, 6);
    const dedupeKey = `${primaryKanji}|${primaryKana}|${meanings[0] || ""}`;

    if (unique.has(dedupeKey)) {
      match = entryPattern.exec(xmlText);
      continue;
    }

    unique.add(dedupeKey);

    entries.push({
      sequence,
      kanjiVariants,
      kanaVariants,
      romajiVariants,
      meanings,
      partsOfSpeech,
      primaryKanji,
      primaryKana,
      primaryRomaji: romajiVariants[0] || "",
      normalizedKanaVariants: kanaVariants.map(normalizeKana),
      normalizedRomajiVariants: romajiVariants.map(normalizeText),
      normalizedMeanings: normalizeText(glosses.join(" ")),
      isCommon: priorityTags.length > 0,
    });

    match = entryPattern.exec(xmlText);
  }

  return entries;
}

function buildExactIndex(entries) {
  const index = new Map();

  function add(key, entry) {
    if (!key) return;
    const current = index.get(key);
    if (current) current.push(entry);
    else index.set(key, [entry]);
  }

  for (const entry of entries) {
    for (const value of entry.kanjiVariants) add(`raw:${value}`, entry);
    for (const value of entry.kanaVariants) add(`kana:${normalizeKana(value)}`, entry);
  }

  return index;
}

async function fetchDictionaryBuffer(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Falha ao buscar dicionario em ${url}`);
    }

    return Buffer.from(await response.arrayBuffer());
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
        const compressedBuffer = await fetchDictionaryBuffer(url);
        const xmlText = gunzipSync(compressedBuffer).toString("utf8");
        const entries = parseJmdict(xmlText);

        if (entries.length === 0) {
          throw new Error(`Dicionario vazio em ${url}`);
        }

        dictionaryCache.entries = entries;
        dictionaryCache.exactIndex = buildExactIndex(entries);
        dictionaryCache.loadedAt = Date.now();
        dictionaryCache.source = url;
        return;
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error("Nao foi possivel carregar o dicionario japones publico.");
  })();

  try {
    await dictionaryCache.loadingPromise;
  } finally {
    dictionaryCache.loadingPromise = null;
  }

  return dictionaryCache;
}

function scoreEntry(entry, query, normalizedText, normalizedKana, normalizedRomaji) {
  const hasExactKanji = entry.kanjiVariants.includes(query);
  const hasExactKana = entry.normalizedKanaVariants.includes(normalizedKana);
  const hasExactRomaji =
    Boolean(normalizedRomaji) && entry.normalizedRomajiVariants.includes(normalizedRomaji);
  const kanjiStarts = entry.kanjiVariants.some((value) => value.startsWith(query));
  const kanaStarts = entry.normalizedKanaVariants.some((value) => value.startsWith(normalizedKana));
  const romajiStarts =
    Boolean(normalizedRomaji) &&
    entry.normalizedRomajiVariants.some((value) => value.startsWith(normalizedRomaji));
  const meaningStarts = entry.normalizedMeanings.startsWith(normalizedText);
  const kanjiContains = entry.kanjiVariants.some((value) => value.includes(query));
  const kanaContains = entry.normalizedKanaVariants.some((value) => value.includes(normalizedKana));
  const romajiContains =
    Boolean(normalizedRomaji) &&
    entry.normalizedRomajiVariants.some((value) => value.includes(normalizedRomaji));
  const meaningContains = entry.normalizedMeanings.includes(normalizedText);

  if (hasExactKanji || hasExactKana) return 0;
  if (hasExactRomaji) return 1;
  if (kanjiStarts) return 2;
  if (kanaStarts) return 3;
  if (romajiStarts) return 4;
  if (meaningStarts) return 5;
  if (kanjiContains) return 6;
  if (kanaContains) return 7;
  if (romajiContains) return 8;
  if (meaningContains) return 9;
  return 99;
}

function searchEntries(entries, query, limit) {
  const safeQuery = String(query || "").trim();
  if (!safeQuery) return [];

  const normalizedText = normalizeText(safeQuery);
  const normalizedKana = normalizeKana(safeQuery);
  const normalizedRomaji = normalizedText.replace(/[^a-z\s-]/g, "");
  const matches = [];

  for (const entry of entries) {
    const score = scoreEntry(entry, safeQuery, normalizedText, normalizedKana, normalizedRomaji);
    if (score === 99) continue;
    matches.push({ entry, score });
  }

  return matches
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.entry.isCommon !== b.entry.isCommon) {
        return a.entry.isCommon ? -1 : 1;
      }

      const aLength = (a.entry.primaryKanji || a.entry.primaryKana).length;
      const bLength = (b.entry.primaryKanji || b.entry.primaryKana).length;
      if (aLength !== bLength) {
        return aLength - bLength;
      }

      return (a.entry.primaryKanji || a.entry.primaryKana).localeCompare(
        b.entry.primaryKanji || b.entry.primaryKana,
        "ja"
      );
    })
    .slice(0, limit)
    .map(({ entry }) => formatDictionaryResult(entry));
}

function formatDictionaryResult(entry, metadata = {}) {
  return {
    kanji: entry.primaryKanji || entry.primaryKana,
    kana: entry.primaryKana,
    reading: entry.primaryKana,
    romaji: entry.primaryRomaji,
    translation: entry.meanings.join("; "),
    meanings: entry.meanings,
    common: entry.isCommon,
    partsOfSpeech: entry.partsOfSpeech,
    variants: {
      kanji: entry.kanjiVariants,
      kana: entry.kanaVariants,
    },
    sequence: entry.sequence,
    ...metadata,
  };
}

function exactEntries(cache, value) {
  const rawMatches = cache.exactIndex.get(`raw:${value}`) || [];
  const kanaMatches = cache.exactIndex.get(`kana:${normalizeKana(value)}`) || [];
  return [...new Map([...rawMatches, ...kanaMatches].map((entry) => [entry.sequence, entry])).values()];
}

function sortDictionaryEntries(entries) {
  return [...entries].sort((a, b) => {
    if (a.isCommon !== b.isCommon) return a.isCommon ? -1 : 1;
    return (a.primaryKanji || a.primaryKana).localeCompare(b.primaryKanji || b.primaryKana, "ja");
  });
}

function keepFirstResultPerSequence(results) {
  const seen = new Set();
  return results.filter((result) => {
    if (seen.has(result.sequence)) return false;
    seen.add(result.sequence);
    return true;
  });
}

function searchDictionary(cache, query, limit) {
  const safeQuery = String(query || "").trim();
  const literalEntries = sortDictionaryEntries(exactEntries(cache, safeQuery));
  if (literalEntries.length > 0) {
    const literalResults = literalEntries.map((entry) =>
      formatDictionaryResult(entry, {
        matchedSurface: safeQuery,
        dictionaryForm: safeQuery,
        conjugations: [],
        auxiliaries: [],
        deinflected: false,
        confidence: "exact",
      })
    );
    const suggestions = searchEntries(cache.entries, safeQuery, limit);
    return keepFirstResultPerSequence([...literalResults, ...suggestions]).slice(0, limit);
  }

  if (/[^\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]/u.test(safeQuery)) {
    return searchEntries(cache.entries, safeQuery, limit);
  }

  const matches = [];
  for (const candidate of deinflectJapanese(safeQuery)) {
    for (const entry of exactEntries(cache, candidate.form)) {
      if (!matchesRequiredPartOfSpeech(entry.partsOfSpeech, candidate.requiredPos)) continue;
      matches.push({ entry, candidate });
    }
  }

  if (matches.length === 0) return searchEntries(cache.entries, safeQuery, limit);

  const unique = new Map();
  for (const match of matches) {
    const existing = unique.get(match.entry.sequence);
    if (!existing || match.candidate.cost < existing.candidate.cost) {
      unique.set(match.entry.sequence, match);
    }
  }

  return [...unique.values()]
    .sort((a, b) => {
      if (a.candidate.cost !== b.candidate.cost) return a.candidate.cost - b.candidate.cost;
      if (a.entry.isCommon !== b.entry.isCommon) return a.entry.isCommon ? -1 : 1;
      return a.candidate.form.length - b.candidate.form.length;
    })
    .slice(0, limit)
    .map(({ entry, candidate }) =>
      formatDictionaryResult(entry, {
        matchedSurface: safeQuery,
        dictionaryForm: candidate.form,
        conjugations: candidate.conjugations,
        conjugation: candidate.conjugations.join(" + "),
        auxiliaries: candidate.auxiliaries,
        deinflected: true,
        confidence: candidate.cost <= 2.1 ? "high" : "medium",
      })
    );
}

function findModernJmdictEntry(cache, candidateForms) {
  for (const form of candidateForms) {
    const entry = sortDictionaryEntries(exactEntries(cache, form))[0];
    if (entry) return { entry, form };
  }
  return null;
}

function formatWiktionaryResult(cache, entry) {
  const modernMatch = findModernJmdictEntry(cache, entry.candidateForms);
  const meanings = modernMatch?.entry.meanings || entry.definitions;
  const partsOfSpeech = modernMatch?.entry.partsOfSpeech || ["classical"];
  const dictionaryForm = modernMatch?.form || entry.query;
  const reading = entry.reading || modernMatch?.entry.primaryKana || "";

  return {
    kanji: entry.query,
    kana: reading,
    reading,
    romaji: reading ? kanaToRomaji(reading) : "",
    translation: meanings.join("; "),
    meanings,
    common: modernMatch?.entry.isCommon || false,
    partsOfSpeech,
    variants: {
      kanji: [entry.query],
      kana: reading ? [reading] : [],
    },
    sequence: `wiktionary:${entry.pageId || entry.pageTitle}:${entry.query}`,
    matchedSurface: entry.query,
    dictionaryForm,
    conjugations: [entry.label],
    conjugation: entry.label,
    auxiliaries: [],
    deinflected: dictionaryForm !== entry.query,
    confidence: modernMatch ? "medium" : "low",
    literary: entry.classical,
    definitionsJapanese: entry.definitions,
    source: "Wiktionary Japanese",
    sourceUrl: entry.sourceUrl,
  };
}

function hasSelectableMatch(results, query) {
  return results.some(
    (result) =>
      result.matchedSurface === query ||
      result.kanji === query ||
      result.kana === query ||
      result.reading === query
  );
}

async function searchDictionaryWithFallback(cache, query, limit) {
  const results = searchDictionary(cache, query, limit);
  if (hasSelectableMatch(results, query)) {
    return { results, usedWiktionary: false };
  }

  try {
    const wiktionaryEntries = await lookupJapaneseWiktionary(query);
    const fallbackResults = wiktionaryEntries.map((entry) => formatWiktionaryResult(cache, entry));
    return {
      results: keepFirstResultPerSequence([...fallbackResults, ...results]).slice(0, limit),
      usedWiktionary: fallbackResults.length > 0,
    };
  } catch (error) {
    console.warn("[dictionary/japanese] Wiktionary fallback failed", {
      query,
      message: error?.message,
    });
    return { results, usedWiktionary: false };
  }
}

function buildSuccessPayload({ query, limit, results, cache, usedWiktionary = false }) {
  const jmdictAttribution =
    "Data from JMdict/EDICT by EDRDG (CC BY-SA 3.0); source file JMdict_e.gz from the official EDRDG HTTPS distribution.";
  return {
    ok: true,
    query,
    limit,
    results,
    source: usedWiktionary ? "JMdict_e + Wiktionary Japanese" : "JMdict_e",
    sourceUrl: cache.source,
    attribution: usedWiktionary
      ? `${jmdictAttribution} ${JAPANESE_WIKTIONARY_ATTRIBUTION}`
      : jmdictAttribution,
    loadedAt: cache.loadedAt,
  };
}

async function handleSearch(request) {
  const requestUrl = new URL(request.url);
  const query = requestUrl.searchParams.get("q") || "";
  const shouldWarm = requestUrl.searchParams.get("warm") === "1";

  try {
    const { searchParams } = requestUrl;
    const requestedLimit = Number(searchParams.get("limit") || DEFAULT_SEARCH_LIMIT);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;

    if (query.trim().length < 1 && !shouldWarm) {
      return NextResponse.json(
        buildSuccessPayload({
          query,
          limit,
          results: [],
          cache: { source: DICTIONARY_URLS[0], loadedAt: dictionaryCache.loadedAt || null },
        })
      );
    }

    const cache = await loadDictionary();
    const { results, usedWiktionary } = await searchDictionaryWithFallback(cache, query, limit);

    return NextResponse.json(
      buildSuccessPayload({ query, limit, results, cache, usedWiktionary })
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        query,
        results: [],
        message: "Falha ao consultar dicionario japones publico.",
        detail: String(error),
      },
      { status: 500 }
    );
  }
}

export const GET = protectedRoute(handleSearch);
