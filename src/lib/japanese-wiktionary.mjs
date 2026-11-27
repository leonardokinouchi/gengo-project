const WIKTIONARY_API_URL = "https://ja.wiktionary.org/w/api.php";
const WIKTIONARY_PAGE_URL = "https://ja.wiktionary.org/wiki/";
const REQUEST_TIMEOUT_MS = 12000;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_CACHE_ENTRIES = 500;

const lookupCache = new Map();
const pendingLookups = new Map();

function normalizeLookupValue(value) {
  return String(value || "").normalize("NFKC").trim();
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function replaceOkuriganaTemplates(value, candidateForms) {
  return String(value || "").replace(
    /\{\{おくりがな2\|([^|{}]+)\|[^|{}]*\|([^|{}]+)\|[^{}]*\}\}/g,
    (_, kanji, okurigana) => {
      const form = `${kanji}${okurigana}`.trim();
      if (form) candidateForms?.add(form);
      return form;
    }
  );
}

export function cleanWiktionaryText(value, candidateForms = new Set()) {
  let cleaned = replaceOkuriganaTemplates(value, candidateForms);

  cleaned = cleaned
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, (_, target, label) => {
      candidateForms.add(target.trim());
      return label;
    })
    .replace(/\[\[([^\]#|]+)(?:#[^\]]*)?\]\]/g, (_, target) => {
      candidateForms.add(target.trim());
      return target;
    });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    cleaned = cleaned.replace(/\{\{[^{}]*\}\}/g, "");
  }

  return decodeHtmlEntities(cleaned)
    .replace(/<[^>]+>/g, "")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function headingInfo(line) {
  const match = String(line || "").match(/^(={2,6})\s*(.*?)\s*\1$/);
  if (!match) return null;
  return { level: match[1].length, rawTitle: match[2] };
}

export function extractWiktionaryReference(wikitext) {
  for (const line of String(wikitext || "").split(/\r?\n/)) {
    if (!line.includes("参照")) continue;
    const match = line.match(/\[\[([^\]#|]+)(?:#[^\]|]*)?(?:\|[^\]]+)?\]\]/);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

export function parseWiktionaryEntry({ query, pageTitle, pageId, wikitext }) {
  const safeQuery = normalizeLookupValue(query);
  const lines = String(wikitext || "").split(/\r?\n/);
  let languageHeading = "";

  for (let index = 0; index < lines.length; index += 1) {
    const heading = headingInfo(lines[index]);
    if (!heading) continue;

    if (heading.level === 2) languageHeading = heading.rawTitle;
    if (heading.level !== 3) continue;

    const headingTitle = cleanWiktionaryText(heading.rawTitle);
    if (!headingTitle.includes(safeQuery)) continue;

    const blockLines = [];
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const nextHeading = headingInfo(lines[cursor]);
      if (nextHeading && nextHeading.level <= heading.level) break;
      blockLines.push(lines[cursor]);
    }

    const candidateForms = new Set();
    const definitions = blockLines
      .filter((line) => /^#(?![#*:])/.test(line))
      .map((line) => cleanWiktionaryText(line.replace(/^#\s*/, ""), candidateForms))
      .filter(Boolean);

    if (definitions.length === 0) continue;

    const classical = /ojp|古典日本語/u.test(languageHeading);
    const reading = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(pageTitle)
      ? pageTitle
      : "";

    candidateForms.delete(safeQuery);
    candidateForms.delete(pageTitle);

    return {
      query: safeQuery,
      pageTitle,
      pageId,
      reading,
      definitions,
      candidateForms: [...candidateForms],
      label: classical ? "forma literaria/classica" : "Wiktionary Japanese",
      classical,
      sourceUrl: `${WIKTIONARY_PAGE_URL}${encodeURIComponent(safeQuery)}`,
    };
  }

  return null;
}

async function fetchWiktionaryJson(params, fetchImpl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const url = new URL(WIKTIONARY_API_URL);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");

  try {
    const response = await fetchImpl(url, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "User-Agent": "GengoLanguageStudy/0.1 (https://github.com/leonardokinouchi)",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Wiktionary respondeu com status ${response.status}`);
    }

    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchParsedPage(title, fetchImpl) {
  const data = await fetchWiktionaryJson(
    {
      action: "parse",
      page: title,
      prop: "wikitext",
      redirects: "1",
    },
    fetchImpl
  );

  if (!data.parse?.wikitext) return null;
  return {
    title: data.parse.title || title,
    pageId: data.parse.pageid || null,
    wikitext: data.parse.wikitext,
  };
}

async function performLookup(query, fetchImpl) {
  let page = await fetchParsedPage(query, fetchImpl);
  if (!page) return [];

  const reference = extractWiktionaryReference(page.wikitext);
  if (reference && normalizeLookupValue(reference) !== normalizeLookupValue(page.title)) {
    const referencedPage = await fetchParsedPage(reference, fetchImpl);
    if (referencedPage) page = referencedPage;
  }

  const entry = parseWiktionaryEntry({
    query,
    pageTitle: page.title,
    pageId: page.pageId,
    wikitext: page.wikitext,
  });
  return entry ? [entry] : [];
}

function setCachedLookup(key, value, now) {
  if (lookupCache.size >= MAX_CACHE_ENTRIES) {
    lookupCache.delete(lookupCache.keys().next().value);
  }
  lookupCache.set(key, { value, loadedAt: now });
}

export async function lookupJapaneseWiktionary(query, options = {}) {
  const safeQuery = normalizeLookupValue(query);
  if (!safeQuery) return [];

  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now ?? Date.now();
  const cached = lookupCache.get(safeQuery);
  if (cached && now - cached.loadedAt < CACHE_TTL_MS) return cached.value;

  if (pendingLookups.has(safeQuery)) return pendingLookups.get(safeQuery);

  const lookupPromise = performLookup(safeQuery, fetchImpl)
    .then((result) => {
      setCachedLookup(safeQuery, result, now);
      return result;
    })
    .finally(() => pendingLookups.delete(safeQuery));

  pendingLookups.set(safeQuery, lookupPromise);
  return lookupPromise;
}

export function clearJapaneseWiktionaryCache() {
  lookupCache.clear();
  pendingLookups.clear();
}

export const JAPANESE_WIKTIONARY_ATTRIBUTION =
  "Definitions from Japanese Wiktionary contributors (CC BY-SA 4.0).";
