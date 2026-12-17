import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getDueItems } from "./srs.js";
import { computeWordCoverage, filterWords, filterPhrases, filterGrammar } from "./study-utils.js";

export async function readApiResponse(response) {
  const result = await response.json();
  if (!response.ok || result.ok === false) throw new Error(result.message || result.error || "HTTP " + response.status);
  return result;
}

export function createGengoServer(request) {
  const server = new McpServer({ name: "gengo", version: "1.0.0" });
  const language = z.enum(["ja", "zh"]);
  const section = z.enum(["words", "phrases", "grammar"]);
  const id = z.string().trim().min(1).max(128);
  const field = z.string().trim().min(1).max(10000);
  const pagination = { offset: z.int().nonnegative().default(0), limit: z.int().min(1).max(50).default(10) };
  function page(items, { offset, limit }) {
    return { total: items.length, items: items.slice(offset, offset + limit) };
  }
  function tool(name, description, schema, handler, readOnlyHint = false) {
    server.registerTool(name, {
      description, inputSchema: z.strictObject({ language, ...schema }), annotations: { readOnlyHint },
    }, async (args) => {
      try {
        const result = await handler(args);
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error.message }] };
      }
    });
  }

  const study = async (lang) => (await request("study-data?language=" + lang)).data;
  const texts = async (lang) => (await request("texts?language=" + lang)).items;
  const filters = { words: filterWords, phrases: filterPhrases, grammar: filterGrammar };

  tool("overview", "Resumo por seção, revisões pendentes e palavras sem frases.", pagination, async (args) => {
    const data = await study(args.language);
    const { uncoveredWords, ...coverage } = computeWordCoverage(data.words, data.phrases, args.language);
    const counts = Object.fromEntries(section.options.map((key) =>
      [key, { total: data[key].length, due: getDueItems(data[key]).length }]));
    return { counts, coverage, uncovered: page(uncoveredWords, args) };
  }, true);

  tool("list_cards", "Consultar cartões, respostas e progresso.", {
    section, query: z.string().default(""), ...pagination,
  }, async (args) => page(filters[args.section]((await study(args.language))[args.section], args.query), args), true);

  const reading = { pinyin: field.describe("Leitura em pinyin ou kana"), translation: field };
  const schemas = {
    words: { hanzi: field, ...reading },
    phrases: { chinese: field.describe("Frase original em japonês ou mandarim"), ...reading },
    grammar: { title: field, explanation: field, example: z.string().max(10000).default("") },
  };
  async function changeCard(lang, key, cardId, values) {
    const { data } = await request("study-data", "PUT", { language: lang, changes: [{ section: key, id: cardId, values }] });
    return data[key].find((item) => item.id === cardId) || { deleted: cardId };
  }
  for (const [key, schema] of Object.entries(schemas)) {
    tool("save_" + key, "Criar um cartão sem id ou editar todos os campos de um cartão existente pelo id.", {
      id: id.optional(), ...schema,
    }, async ({ language, id, ...values }) => {
      if (id && !(await study(language))[key].some((item) => item.id === id)) throw new Error("Cartão não encontrado.");
      return changeCard(language, key, id || randomUUID(), values);
    });
  }
  tool("delete_card", "Excluir cartão após confirmação do usuário.", { section, id },
    (args) => changeCard(args.language, args.section, args.id, null));

  tool("review_queue", "Cartões vencidos. Mostre só a frente, espere a resposta e então revele o verso. Após avaliar, consulte novamente com offset zero.", {
    section: section.optional(), ...pagination,
  }, async (args) => {
    const data = await study(args.language);
    const cards = (args.section ? [args.section] : section.options).flatMap((key) =>
      getDueItems(data[key]).map(({ id, reviewRevision, hanzi, chinese, title, pinyin, translation, explanation, example, dueDate }) => ({
        section: key, id, reviewRevision, dueDate, front: hanzi || chinese || title,
        back: { pinyin, translation, explanation, example },
      })));
    cards.sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate));
    return page(cards, args);
  }, true);

  tool("rate_card", "Registrar a nota do usuário com a revisão da fila. Em conflito consulte a fila de novo.", {
    section, id, reviewRevision: z.int().nonnegative(), difficulty: z.enum(["again", "hard", "good", "easy"]),
  }, (args) => request("reviews", "POST", { ...args, eventId: randomUUID() }));

  tool("list_texts", "Listar textos, músicas e poemas ou ler conteúdo completo e traduções pelo id.", {
    id: id.optional(), kind: z.enum(["text", "song", "poem"]).optional(), ...pagination,
  }, async (args) => {
    const items = await texts(args.language);
    if (args.id) return { item: items.find((item) => item.id === args.id) || null };
    return page(items.filter((item) => !args.kind || item.kind === args.kind)
      .map(({ id, kind, title, author, artist, updatedAt }) => ({ id, kind, title, author, artist, updatedAt })), args);
  }, true);

  const optional = z.string().optional();
  tool("save_text", "Criar ou editar pelo id. Alterar o conteúdo remove marcações que deixarem de coincidir.", {
    id: id.optional(), kind: z.enum(["text", "song", "poem"]), title: field, content: z.string().trim().min(1),
    author: optional, artist: optional, composer: optional, collection: optional, source: optional, notes: optional,
  }, async (args) => {
    const current = args.id && (await texts(args.language)).find((item) => item.id === args.id);
    if (args.id && !current) throw new Error("Texto não encontrado.");
    return request("texts", current ? "PUT" : "POST", { ...current, ...args });
  });
  tool("delete_text", "Excluir texto, poema ou música após confirmação do usuário.", { id },
    (args) => request("texts", "DELETE", args));
  tool("annotate_text", "Marcar um trecho, salvar a tradução e adicionar a palavra ao vocabulário. Índices UTF-16, fim exclusivo.", {
    textId: id, start: z.int().nonnegative(), end: z.int().positive(), text: field, reading: field, translation: field,
    dictionaryForm: optional, conjugation: optional, source: optional,
  }, ({ language, textId, ...translation }) => request("texts/translate", "POST", { language, textId, translation }));

  tool("dictionary", "Pesquisar no dicionário do idioma.", { query: field, limit: z.int().min(1).max(20).default(5) },
    ({ language, query, limit }) => request("dictionary/" + (language === "ja" ? "japanese/" : "") +
      "search?" + new URLSearchParams({ q: query, limit })), true);
  tool("generate_phrases", "Gerar sugestões com IA. Consome cota. Sem palavras, usa vocabulário sem exemplos.", {
    level: optional, count: z.int().min(1).max(5).optional(), style: z.enum(["daily", "conversation", "reading", "exam"]).optional(),
    words: z.array(z.object({ script: field, reading: optional, translation: optional })).min(1).max(10).optional(),
  }, (args) => request("ai/generate-phrases", "POST", args));
  tool("generate_grammar", "Gerar sugestões de gramática com IA. Consome cota.", {
    level: optional, count: z.int().min(1).max(3).optional(), topics: z.array(field).max(5).optional(),
  }, (args) => request("ai/generate-grammar", "POST", args));
  return server;
}
