import { generateGrammar } from "@/lib/ai-service";

export const dynamic = "force-dynamic";

const VALID_LANGUAGES = ["zh", "ja"];
const MIN_COUNT = 1;
const MAX_COUNT = 3;
const DEFAULT_COUNT = 1;
const MAX_TOPICS = 5;
const MAX_LEVEL_LENGTH = 32;

function validateBody(body) {
  const errors = [];

  if (!body.language || !VALID_LANGUAGES.includes(body.language)) {
    errors.push(`language deve ser ${VALID_LANGUAGES.join(" ou ")}`);
  }

  if (body.count !== undefined) {
    const count = Number(body.count);
    if (!Number.isFinite(count) || count < MIN_COUNT || count > MAX_COUNT) {
      errors.push(`count deve ser entre ${MIN_COUNT} e ${MAX_COUNT}`);
    }
  }

  if (body.topics !== undefined) {
    if (!Array.isArray(body.topics)) {
      errors.push("topics deve ser um array");
    } else {
      if (body.topics.length > MAX_TOPICS) {
        errors.push(`topics deve ter no maximo ${MAX_TOPICS} itens`);
      }

      for (const topic of body.topics) {
        if (typeof topic !== "string" || !topic.trim()) {
          errors.push("Cada topic deve ser uma string nao vazia");
          break;
        }
      }
    }
  }

  if (body.level !== undefined) {
    if (typeof body.level !== "string" || !body.level.trim()) {
      errors.push("level deve ser uma string nao vazia");
    } else if (body.level.trim().length > MAX_LEVEL_LENGTH) {
      errors.push(`level deve ter no maximo ${MAX_LEVEL_LENGTH} caracteres`);
    }
  }

  return errors;
}

export async function POST(request) {
  try {
    const body = await request.json();
    console.log("[api/generate-grammar] request received", {
      language: body?.language || null,
      level: body?.level || null,
      hasTopics: Array.isArray(body?.topics),
      topicsCount: Array.isArray(body?.topics) ? body.topics.length : 0,
      count: body?.count ?? DEFAULT_COUNT,
    });

    const validationErrors = validateBody(body || {});

    if (validationErrors.length > 0) {
      console.warn("[api/generate-grammar] validation failed", {
        errors: validationErrors,
      });
      return Response.json(
        { ok: false, message: "Dados invalidos", detail: validationErrors.join("; ") },
        { status: 400 }
      );
    }

    const language = body.language;
    const count = Number(body.count) || DEFAULT_COUNT;
    const level = typeof body.level === "string" ? body.level.trim() : "";
    const topics = Array.isArray(body.topics)
      ? body.topics.map((topic) => topic.trim()).filter(Boolean)
      : undefined;

    console.log("[api/generate-grammar] generating grammar", {
      language,
      level: level || null,
      count,
      topicsCount: topics?.length || 0,
      mode: topics?.length ? "explicit-topics" : "auto-discovery",
    });

    const result = await generateGrammar({
      language,
      topics,
      count,
      level,
    });

    console.log("[api/generate-grammar] generation succeeded", {
      language,
      level: level || null,
      groups: Array.isArray(result.results) ? result.results.length : 0,
      usage: result.usage,
    });

    return Response.json({
      ok: true,
      results: result.results,
      usage: result.usage,
    });
  } catch (error) {
    const message =
      error.name === "AbortError"
        ? "Timeout: IA demorou para responder"
        : "Falha ao gerar gramatica";

    console.error("[api/generate-grammar] generation failed", {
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
