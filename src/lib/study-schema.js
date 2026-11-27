export const DEFAULT_STUDY_DATA = {
  words: [],
  hanzi: [],
  grammar: [],
  phrases: [],
};

export const DEFAULT_LANGUAGE = "zh";

export function makeId(prefix = "item") {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

function defaultDueDate() {
  const base = new Date();
  base.setDate(base.getDate() - 1);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(base);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day))).toISOString();
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeLanguage(value, fallback = DEFAULT_LANGUAGE) {
  const language = cleanText(value).toLowerCase();
  return language || fallback;
}

export function normalizeStudyWord(item, options = {}) {
  const language = normalizeLanguage(options.language, DEFAULT_LANGUAGE);
  const now = new Date().toISOString();
  return {
    id: cleanText(item?.id) || makeId("word"),
    language: normalizeLanguage(item?.language, language),
    hanzi: cleanText(item?.hanzi),
    pinyin: cleanText(item?.pinyin),
    translation: cleanText(item?.translation),
    createdAt: cleanText(item?.createdAt) || now,
    reviewRevision: Number.isInteger(item?.reviewRevision) ? item.reviewRevision : 0,
    reviewsCount: Number.isFinite(item?.reviewsCount) ? item.reviewsCount : 0,
    intervalDays: Number.isFinite(item?.intervalDays) ? item.intervalDays : 0,
    easeFactor: Number.isFinite(item?.easeFactor) ? item.easeFactor : 2.5,
    dueDate: cleanText(item?.dueDate) || defaultDueDate(),
    lastReviewedAt: cleanText(item?.lastReviewedAt) || null,
    phase: cleanText(item?.phase) || "learning",
    lapses: Number.isFinite(item?.lapses) ? item.lapses : 0,
    stepIndex: Number.isFinite(item?.stepIndex) ? item.stepIndex : 0,
  };
}

function normalizeHanzi(item, language) {
  const now = new Date().toISOString();
  return {
    id: cleanText(item?.id) || makeId("hanzi"),
    language: normalizeLanguage(item?.language, language),
    hanzi: cleanText(item?.hanzi),
    pinyin: cleanText(item?.pinyin),
    meaning: cleanText(item?.meaning),
    createdAt: cleanText(item?.createdAt) || now,
  };
}

function normalizeGrammar(item, language) {
  const now = new Date().toISOString();
  return {
    id: cleanText(item?.id) || makeId("grammar"),
    language: normalizeLanguage(item?.language, language),
    title: cleanText(item?.title),
    explanation: cleanText(item?.explanation),
    example: cleanText(item?.example),
    createdAt: cleanText(item?.createdAt) || now,
    reviewRevision: Number.isInteger(item?.reviewRevision) ? item.reviewRevision : 0,
    reviewsCount: Number.isFinite(item?.reviewsCount) ? item.reviewsCount : 0,
    intervalDays: Number.isFinite(item?.intervalDays) ? item.intervalDays : 0,
    easeFactor: Number.isFinite(item?.easeFactor) ? item.easeFactor : 2.5,
    dueDate: cleanText(item?.dueDate) || defaultDueDate(),
    lastReviewedAt: cleanText(item?.lastReviewedAt) || null,
    phase: cleanText(item?.phase) || "learning",
    lapses: Number.isFinite(item?.lapses) ? item.lapses : 0,
    stepIndex: Number.isFinite(item?.stepIndex) ? item.stepIndex : 0,
  };
}

function normalizePhrase(item, language) {
  const now = new Date().toISOString();
  return {
    id: cleanText(item?.id) || makeId("phrase"),
    language: normalizeLanguage(item?.language, language),
    chinese: cleanText(item?.chinese),
    pinyin: cleanText(item?.pinyin),
    translation: cleanText(item?.translation),
    createdAt: cleanText(item?.createdAt) || now,
    reviewRevision: Number.isInteger(item?.reviewRevision) ? item.reviewRevision : 0,
    reviewsCount: Number.isFinite(item?.reviewsCount) ? item.reviewsCount : 0,
    intervalDays: Number.isFinite(item?.intervalDays) ? item.intervalDays : 0,
    easeFactor: Number.isFinite(item?.easeFactor) ? item.easeFactor : 2.5,
    dueDate: cleanText(item?.dueDate) || defaultDueDate(),
    lastReviewedAt: cleanText(item?.lastReviewedAt) || null,
    phase: cleanText(item?.phase) || "learning",
    lapses: Number.isFinite(item?.lapses) ? item.lapses : 0,
    stepIndex: Number.isFinite(item?.stepIndex) ? item.stepIndex : 0,
  };
}

export function normalizeStudyData(input, options = {}) {
  const raw = input && typeof input === "object" ? input : {};
  const language = normalizeLanguage(options.language, DEFAULT_LANGUAGE);
  return {
    words: Array.isArray(raw.words)
      ? raw.words.map((item) => normalizeStudyWord(item, { language }))
      : [],
    hanzi: Array.isArray(raw.hanzi) ? raw.hanzi.map((item) => normalizeHanzi(item, language)) : [],
    grammar: Array.isArray(raw.grammar)
      ? raw.grammar.map((item) => normalizeGrammar(item, language))
      : [],
    phrases: Array.isArray(raw.phrases)
      ? raw.phrases.map((item) => normalizePhrase(item, language))
      : [],
  };
}
