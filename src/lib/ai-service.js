import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildBatchUncoveredPrompt,
  buildGenerateGrammarPrompt,
  buildGeneratePhrasesPrompt,
  getDefaultGrammarTopics,
} from "@/lib/ai-prompts";

const OPENCODE_BASE_URL = "https://opencode.ai/zen/v1";
const OPENCODE_MODEL = "deepseek-v4-flash-free";
const PHRASE_MODEL = "gpt-6-luna";
const PHRASE_REQUEST_TIMEOUT_MS = 60000;
const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
const GRAMMAR_REQUEST_TIMEOUT_MS = 60000;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 1500;
const GRAMMAR_TOPICS_PER_BATCH = 3;

function getApiKey() {
  const key = process.env.OPENCODE_API_KEY;
  if (!key) {
    console.error("[ai-service] OPENCODE_API_KEY is missing");
    throw new Error("Variavel de ambiente OPENCODE_API_KEY nao configurada.");
  }
  return key;
}

async function callOpenCode(prompt, options = {}) {
  const apiKey = getApiKey();
  const timeoutMs = options.timeoutMs || DEFAULT_REQUEST_TIMEOUT_MS;
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      console.log("[ai-service] calling OpenCode", {
        model: OPENCODE_MODEL,
        promptLength: prompt.length,
        timeoutMs,
        attempt: attempt + 1,
      });

      const response = await fetch(`${OPENCODE_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: OPENCODE_MODEL,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.7,
          max_tokens: options.maxTokens || 4096,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text();
        const error = new Error(`OpenCode API error ${response.status}: ${body}`);
        error.status = response.status;

        console.error("[ai-service] OpenCode responded with error", {
          status: response.status,
          attempt: attempt + 1,
          body,
        });

        const canRetry =
          attempt < MAX_RETRIES && [502, 503, 504].includes(response.status);

        if (canRetry) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }

        throw error;
      }

      const data = await response.json();
      console.log("[ai-service] OpenCode call succeeded", {
        hasChoices: Boolean(data.choices?.length),
        attempt: attempt + 1,
      });
      return data.choices?.[0]?.message?.content || "";
    } catch (error) {
      lastError = error;

      const canRetry =
        attempt < MAX_RETRIES &&
        (error?.name === "AbortError" || [502, 503, 504].includes(error?.status));

      if (!canRetry) {
        throw error;
      }

      console.warn("[ai-service] retrying OpenCode request", {
        attempt: attempt + 1,
        reason: error?.name || error?.message,
      });
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError;
}

async function callCodexCli(prompt) {
  const directory = await mkdtemp(join(tmpdir(), "gengo-phrases-"));
  try {
    const outputPath = join(directory, "answer.json");
    const schemaPath = join(directory, "schema.json");
    const fields = { script: { type: "string" }, reading: { type: "string" }, translation: { type: "string" } };
    const phrase = { type: "object", properties: fields, required: Object.keys(fields), additionalProperties: false };
    const result = {
      type: "object",
      properties: { word: { type: "string" }, phrases: { type: "array", items: phrase } },
      required: ["word", "phrases"],
      additionalProperties: false,
    };
    await writeFile(schemaPath, JSON.stringify({
      type: "object",
      properties: { results: { type: "array", items: result } },
      required: ["results"],
      additionalProperties: false,
    }));

    const executable = process.env.CODEX_CLI_PATH;
    const launcher = join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@openai", "codex", "bin", "codex.js");
    await new Promise((resolve, reject) => {
      const cli = spawn(
        executable || process.execPath,
        [
          ...(executable ? [] : [launcher]),
          "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check",
          "--sandbox", "read-only", "--disable", "shell_tool", "--disable", "apps",
          "--disable", "multi_agent", "-c", 'web_search="disabled"',
          "-c", 'model_reasoning_effort="low"', "--model", PHRASE_MODEL,
          "--output-schema", schemaPath, "--output-last-message", outputPath,
          "--", prompt,
        ],
        {
          cwd: directory,
          stdio: "ignore",
          timeout: PHRASE_REQUEST_TIMEOUT_MS,
          windowsHide: true,
        }
      );
      cli.once("error", (error) => {
        console.error("[ai-service] Codex CLI process failed", { code: error.code });
        reject(new Error("Falha ao executar o Codex CLI."));
      });
      cli.once("close", (code, signal) => {
        if (signal === "SIGTERM") {
          const error = new Error("O Codex CLI demorou para responder.");
          error.name = "AbortError";
          reject(error);
        } else if (code !== 0) {
          reject(new Error("O Codex CLI encerrou sem gerar frases."));
        } else {
          resolve();
        }
      });
    });

    return await readFile(outputPath, "utf8");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function extractJSON(text) {
  const cleaned = text.trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(cleaned);
}

async function getParsedAiResponse(prompt, options = {}) {
  let lastError;
  const maxParseRetries = options.parseRetries ?? 1;

  for (let attempt = 0; attempt <= maxParseRetries; attempt += 1) {
    const raw = await (options.useCodex ? callCodexCli(prompt) : callOpenCode(prompt, options));

    try {
      return {
        raw,
        parsed: extractJSON(raw),
      };
    } catch (error) {
      lastError = error;
      console.error("[ai-service] failed to parse AI JSON", {
        attempt: attempt + 1,
        message: error?.message,
        rawPreview: raw.slice(0, 500),
      });

      if (attempt >= maxParseRetries) {
        throw error;
      }
    }
  }

  throw lastError;
}

function chunkArray(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export async function generatePhrases({ language, words, count = 2, level, style }) {
  console.log("[ai-service] generatePhrases", {
    language,
    level: level || null,
    style: style || "daily",
    count,
    wordsCount: words.length,
  });

  const prompt = buildGeneratePhrasesPrompt({ language, words, count, level, style });
  const { raw, parsed } = await getParsedAiResponse(prompt, { useCodex: true });

  if (!parsed.results || !Array.isArray(parsed.results)) {
    console.error("[ai-service] invalid AI response format for generatePhrases", {
      rawPreview: raw.slice(0, 500),
    });
    throw new Error("Resposta da IA invalida: formato inesperado");
  }

  return {
    results: parsed.results,
    usage: {
      wordsProcessed: words.length,
      phrasesGenerated: parsed.results.reduce(
        (sum, result) => sum + (result.phrases?.length || 0),
        0
      ),
    },
  };
}

export async function generateForUncoveredWords({
  language,
  uncoveredWords,
  count = 2,
  level,
  style,
}) {
  console.log("[ai-service] generateForUncoveredWords", {
    language,
    level: level || null,
    style: style || "daily",
    count,
    wordsCount: uncoveredWords.length,
  });

  const prompt = buildBatchUncoveredPrompt({
    language,
    words: uncoveredWords,
    count,
    level,
    style,
  });
  const { raw, parsed } = await getParsedAiResponse(prompt, { useCodex: true });

  if (!parsed.results || !Array.isArray(parsed.results)) {
    console.error("[ai-service] invalid AI response format for generateForUncoveredWords", {
      rawPreview: raw.slice(0, 500),
    });
    throw new Error("Resposta da IA invalida: formato inesperado");
  }

  return {
    results: parsed.results,
    usage: {
      wordsProcessed: uncoveredWords.length,
      phrasesGenerated: parsed.results.reduce(
        (sum, result) => sum + (result.phrases?.length || 0),
        0
      ),
    },
  };
}

export async function generateGrammar({ language, topics, count = 1, level }) {
  const effectiveTopics =
    Array.isArray(topics) && topics.length > 0 ? topics : getDefaultGrammarTopics(language);

  console.log("[ai-service] generateGrammar", {
    language,
    level: level || null,
    count,
    topicsCount: effectiveTopics.length,
  });

  const batches = chunkArray(effectiveTopics, GRAMMAR_TOPICS_PER_BATCH);
  const allResults = [];

  for (const batch of batches) {
    const prompt = buildGenerateGrammarPrompt({
      language,
      topics: batch,
      count,
      level,
    });
    const { raw, parsed } = await getParsedAiResponse(prompt, {
      timeoutMs: GRAMMAR_REQUEST_TIMEOUT_MS,
    });

    if (!parsed.results || !Array.isArray(parsed.results)) {
      console.error("[ai-service] invalid AI response format for generateGrammar", {
        rawPreview: raw.slice(0, 500),
        batchTopics: batch,
      });
      throw new Error("Resposta da IA invalida: formato inesperado");
    }

    allResults.push(...parsed.results);
  }

  return {
    results: allResults,
    usage: {
      topicsProcessed: effectiveTopics.length,
      grammarGenerated: allResults.reduce(
        (sum, result) => sum + (Array.isArray(result.grammar) ? result.grammar.length : 0),
        0
      ),
    },
  };
}
