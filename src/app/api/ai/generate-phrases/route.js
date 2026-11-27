import { db, readStudyData } from "@/lib/db";
import { generateForUncoveredWords, generatePhrases } from "@/lib/ai-service";
import { computeWordCoverage } from "@/lib/study-utils";

export const dynamic = "force-dynamic";

const VALID_LANGUAGES = ["zh", "ja"];
const MIN_WORDS = 1;
const MAX_WORDS = 10;
const MIN_COUNT = 1;
const MAX_COUNT = 5;
const DEFAULT_COUNT = 2;
const MAX_LEVEL_LENGTH = 32;
const VALID_STYLES = ["daily", "conversation", "reading", "exam"];

function validateBody(body) {
  const errors = [];

  if (body.language && !VALID_LANGUAGES.includes(body.language)) {
    errors.push(`language deve ser ${VALID_LANGUAGES.join(" ou ")}`);
  }

  if (body.count !== undefined) {
    const count = Number(body.count);
    if (!Number.isFinite(count) || count < MIN_COUNT || count > MAX_COUNT) {
      errors.push(`count deve ser entre ${MIN_COUNT} e ${MAX_COUNT}`);
    }
  }

  if (body.level !== undefined) {
    if (typeof body.level !== "string" || !body.level.trim()) {
      errors.push("level deve ser uma string nao vazia");
    } else if (body.level.trim().length > MAX_LEVEL_LENGTH) {
      errors.push(`level deve ter no maximo ${MAX_LEVEL_LENGTH} caracteres`);
    }
  }

  if (body.style !== undefined && !VALID_STYLES.includes(body.style)) {
    errors.push(`style deve ser ${VALID_STYLES.join(", ")}`);
  }

  if (body.words !== undefined) {
    if (!Array.isArray(body.words)) {
      errors.push("words deve ser um array");
    } else {
      if (body.words.length < MIN_WORDS || body.words.length > MAX_WORDS) {
        errors.push(`words deve ter entre ${MIN_WORDS} e ${MAX_WORDS} itens`);
      }
      for (const word of body.words) {
        if (!word.script || typeof word.script !== "string" || !word.script.trim()) {
          errors.push("Cada word deve ter um campo 'script' nao vazio");
          break;
        }
      }
    }
  }

  return errors;
}

export async function POST(request) {
  try {
    const body = await request.json();
    console.log("[api/generate-phrases] request received", {
      language: body?.language || "zh",
      level: body?.level || null,
      style: body?.style || "daily",
      hasWords: Array.isArray(body?.words),
      wordsCount: Array.isArray(body?.words) ? body.words.length : 0,
      count: body?.count ?? DEFAULT_COUNT,
    });

    const validationErrors = validateBody(body || {});

    if (validationErrors.length > 0) {
      console.warn("[api/generate-phrases] validation failed", {
        errors: validationErrors,
      });
      return Response.json(
        { ok: false, message: "Dados invalidos", detail: validationErrors.join("; ") },
        { status: 400 }
      );
    }

    const language = body.language || "zh";
    const count = body.count || DEFAULT_COUNT;
    const level = typeof body.level === "string" ? body.level.trim() : "";
    const style = body.style || "daily";

    let results;
    let usage;

    if (body.words && body.words.length > 0) {
      console.log("[api/generate-phrases] generating for explicit words", {
        language,
        level: level || null,
        count,
        wordsCount: body.words.length,
      });

      const result = await generatePhrases({
        language,
        words: body.words,
        count,
        level,
        style,
      });
      results = result.results;
      usage = result.usage;
    } else {
      const data = readStudyData(db, { language });
      const coverage = computeWordCoverage(data.words, data.phrases, language);
      const uncovered = coverage.uncoveredWords.slice(0, MAX_WORDS);

      console.log("[api/generate-phrases] generating for uncovered words", {
        language,
        level: level || null,
        totalWords: data.words.length,
        totalPhrases: data.phrases.length,
        uncoveredCount: coverage.uncoveredWords.length,
        selectedCount: uncovered.length,
      });

      if (uncovered.length === 0) {
        console.log("[api/generate-phrases] no uncovered words found", { language });
        return Response.json({
          ok: true,
          results: [],
          usage: { wordsProcessed: 0, phrasesGenerated: 0 },
          message: "Todas as palavras ja possuem frases de exemplo",
        });
      }

      const uncoveredForLLM = uncovered.map((word) => ({
        script: word.hanzi,
        reading: word.pinyin,
        translation: word.translation,
      }));

      const result = await generateForUncoveredWords({
        language,
        uncoveredWords: uncoveredForLLM,
        count,
        level,
        style,
      });
      results = result.results;
      usage = result.usage;
    }

    console.log("[api/generate-phrases] generation succeeded", {
      language,
      level: level || null,
      style,
      groups: Array.isArray(results) ? results.length : 0,
      usage,
    });

    return Response.json({ ok: true, results, usage });
  } catch (error) {
    const message =
      error.name === "AbortError"
        ? "Timeout: IA demorou para responder"
        : "Falha ao gerar frases";

    console.error("[api/generate-phrases] generation failed", {
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
    });

    return Response.json(
      { ok: false, message, detail: String(error) },
      { status: 500 }
    );
  }
}
