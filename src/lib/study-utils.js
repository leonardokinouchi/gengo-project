import {
  deinflectJapanese,
  normalizeJapaneseSurface,
} from "./japanese-deinflector.mjs";

export const STUDY_TABS = [
  { id: "dashboard", label: "Visão geral", glyph: "⌂", hint: "Seu ritmo de estudo" },
  { id: "words", label: "Palavras", glyph: "字", hint: "Vocabulário salvo" },
  { id: "review", label: "Revisão", glyph: "↻", hint: "Prática espaçada" },
  { id: "grammar", label: "Gramática", glyph: "文", hint: "Padrões e exemplos" },
  { id: "phrases", label: "Frases", glyph: "句", hint: "Contexto em uso" },
  { id: "texts", label: "Textos", glyph: "本", hint: "Leitura imersiva" },
  { id: "settings", label: "Configurações", glyph: "⚙", hint: "Preferências de estudo" },
];

export const WORD_LIST_LIMIT = 80;

const JAPANESE_TEXT_PATTERN = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー]+/gu;
const MAX_JAPANESE_INFLECTION_SUFFIX_LENGTH = 12;
const japaneseCoverageByPhrase = new WeakMap();

export function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("pt-BR");
}

export function brazilDayStartIsoDate(offsetDays = 0) {
  const base = new Date();
  base.setDate(base.getDate() + offsetDays);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(base);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day))).toISOString();
}

function normalizeText(value) {
  return String(value || "").normalize("NFKC").trim();
}

function japaneseInflectionPrefixes(token) {
  if (token.endsWith("する")) {
    const nounStem = token.slice(0, -2);
    return nounStem ? [nounStem] : ["し", "す"];
  }

  if (token === "くる") return ["き", "こ", "く"];
  if (token === "来る") return ["来"];

  const characters = Array.from(token);
  return characters.length > 1 ? [characters.slice(0, -1).join("")] : [];
}

function japanesePhraseContainsInflection(token, phrase) {
  const phraseText = normalizeText(phrase?.chinese);
  const cached = phrase && typeof phrase === "object" ? japaneseCoverageByPhrase.get(phrase) : null;

  if (cached?.phraseText === phraseText && cached.results.has(token)) {
    return cached.results.get(token);
  }

  const prefixes = japaneseInflectionPrefixes(token);
  let covered = false;

  for (const match of phraseText.matchAll(JAPANESE_TEXT_PATTERN)) {
    const characters = Array.from(match[0]);
    const run = characters.join("");
    const candidateStarts = new Set();

    for (const prefix of prefixes) {
      let start = run.indexOf(prefix);
      while (start !== -1) {
        candidateStarts.add(Array.from(run.slice(0, start)).length);
        start = run.indexOf(prefix, start + 1);
      }
    }

    for (const start of candidateStarts) {
      const lastEnd = Math.min(
        characters.length,
        start + Array.from(token).length + MAX_JAPANESE_INFLECTION_SUFFIX_LENGTH
      );

      for (let end = start + 1; end <= lastEnd; end += 1) {
        const surface = characters.slice(start, end).join("");
        if (
          deinflectJapanese(surface).some(
            (candidate) => normalizeJapaneseSurface(candidate.form) === normalizeJapaneseSurface(token)
          )
        ) {
          covered = true;
          break;
        }
      }

      if (covered) break;
    }

    if (covered) break;
  }

  if (phrase && typeof phrase === "object") {
    const results = cached?.phraseText === phraseText ? cached.results : new Map();
    results.set(token, covered);
    japaneseCoverageByPhrase.set(phrase, { phraseText, results });
  }

  return covered;
}

export function isWordCoveredByPhrase(word, phrase, language) {
  const token = normalizeText(word?.hanzi);
  const phraseText = normalizeText(phrase?.chinese);

  if (!token || !phraseText) {
    return false;
  }

  if (phraseText.includes(token)) {
    return true;
  }

  return language === "ja" && japanesePhraseContainsInflection(token, phrase);
}

export function computeWordCoverage(words, phrases, language) {
  const validWords = words.filter((item) => normalizeText(item?.hanzi).length > 0);
  const uncoveredWords = validWords.filter(
    (word) => !phrases.some((phrase) => isWordCoveredByPhrase(word, phrase, language))
  );

  const coveredWordsCount = validWords.length - uncoveredWords.length;
  const coveragePercent =
    validWords.length === 0 ? 0 : Number(((coveredWordsCount / validWords.length) * 100).toFixed(1));

  return {
    totalWords: validWords.length,
    coveredWordsCount,
    uncoveredWords,
    coveragePercent,
  };
}

export function filterWords(items, query) {
  const normalizedQuery = query.toLowerCase();
  return items.filter((item) =>
    [item.hanzi, item.pinyin, item.translation].some((field) =>
      field.toLowerCase().includes(normalizedQuery)
    )
  );
}

export function filterGrammar(items, query) {
  const normalizedQuery = query.toLowerCase();
  return items.filter((item) =>
    [item.title, item.explanation, item.example].some((field) =>
      field.toLowerCase().includes(normalizedQuery)
    )
  );
}

export function filterPhrases(items, query) {
  const normalizedQuery = query.toLowerCase();
  return items.filter((item) =>
    [item.chinese, item.pinyin, item.translation].some((field) =>
      field.toLowerCase().includes(normalizedQuery)
    )
  );
}
