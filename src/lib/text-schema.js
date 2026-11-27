export const CONTENT_KINDS = ["text", "song", "poem"];

export const CONTENT_KIND_INFO = {
  text: { label: "Texto", plural: "Textos", glyph: "T" },
  song: { label: "Musica", plural: "Musicas", glyph: "♪" },
  poem: { label: "Poema", plural: "Poemas", glyph: "P" },
};

const JAPANESE_KANA_PATTERN = /[\u3040-\u30ff]/u;
const HAN_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeContentKind(value) {
  const kind = cleanText(value).toLowerCase();
  return CONTENT_KINDS.includes(kind) ? kind : "text";
}

export function validateContentLanguage(content, language) {
  const value = cleanText(content);

  if (language === "ja" && !JAPANESE_KANA_PATTERN.test(value)) {
    return "O conteudo precisa estar em japones e conter hiragana ou katakana.";
  }

  if (language === "zh") {
    if (JAPANESE_KANA_PATTERN.test(value)) {
      return "Este conteudo parece estar em japones. Use mandarim neste modulo.";
    }
    if (!HAN_PATTERN.test(value)) {
      return "O conteudo precisa estar em mandarim e conter caracteres chineses.";
    }
  }

  return "";
}

function normalizeTranslation(item, content) {
  const start = Number(item?.start);
  const end = Number(item?.end);
  const text = cleanText(item?.text);

  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) {
    return null;
  }
  if (end > content.length || content.slice(start, end) !== text) {
    return null;
  }

  return {
    id: cleanText(item?.id) || `translation_${start}_${end}`,
    start,
    end,
    text,
    reading: cleanText(item?.reading),
    translation: cleanText(item?.translation),
    source: cleanText(item?.source),
    dictionaryForm: cleanText(item?.dictionaryForm),
    conjugation: cleanText(item?.conjugation),
  };
}

export function normalizeStudyText(input, options = {}) {
  const now = new Date().toISOString();
  const content = cleanText(input?.content ?? input?.lyrics);
  const language = cleanText(options.language || input?.language).toLowerCase();
  const translations = Array.isArray(input?.translations)
    ? input.translations.map((item) => normalizeTranslation(item, content)).filter(Boolean)
    : [];

  return {
    id: cleanText(input?.id),
    language,
    kind: normalizeContentKind(input?.kind),
    title: cleanText(input?.title),
    author: cleanText(input?.author),
    artist: cleanText(input?.artist),
    composer: cleanText(input?.composer),
    collection: cleanText(input?.collection ?? input?.album),
    source: cleanText(input?.source),
    content,
    notes: cleanText(input?.notes),
    translations,
    createdAt: cleanText(input?.createdAt) || now,
    updatedAt: cleanText(input?.updatedAt) || now,
  };
}

export function validateStudyText(item) {
  const type = CONTENT_KIND_INFO[item.kind]?.label.toLowerCase() || "conteudo";
  if (!item.title) return `Informe o titulo do ${type}.`;
  if (!item.content) return `Informe o conteudo do ${type}.`;
  if (!item.language) return "Idioma do conteudo nao informado.";
  return validateContentLanguage(item.content, item.language);
}

export function studyTextToLegacySong(item) {
  return {
    ...item,
    album: item.collection,
    lyrics: item.content,
  };
}
