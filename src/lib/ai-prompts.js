const LANGUAGE_NAMES = {
  zh: "Mandarim",
  ja: "Japones",
};

const READING_SYSTEMS = {
  zh: "pinyin",
  ja: "hiragana/katakana",
};

const SCRIPT_LABELS = {
  zh: "hanzi",
  ja: "kanji/kana",
};

const DEFAULT_GRAMMAR_TOPICS = {
  zh: ["是", "了", "的", "在", "吗", "也", "都", "会", "要", "就"],
  ja: ["は/が", "を/に/で", "ます", "て form", "ない form", "たい form", "から/ので", "よ/ね", "も", "と"],
};

function buildLevelInstruction(level) {
  if (!level) {
    return "Use frases naturais de nivel intermediario.";
  }

  return `O nivel alvo das frases e ${level}. Ajuste vocabulario, gramatica e comprimento para esse nivel.`;
}

const PHRASE_STYLE_INSTRUCTIONS = {
  daily: "Prefira situacoes cotidianas, praticas e faceis de imaginar.",
  conversation: "Prefira falas curtas, naturais e espontaneas, como em um dialogo real.",
  reading: "Use frases com mais contexto, conectores e detalhes, boas para leitura guiada.",
  exam: "Use vocabulario e gramatica coerentes com o nivel informado, como em uma questao de prova.",
};

function buildStyleInstruction(style) {
  return PHRASE_STYLE_INSTRUCTIONS[style] || PHRASE_STYLE_INSTRUCTIONS.daily;
}

function buildWordList(words) {
  return words
    .map((word) => {
      const reading = word.reading ? ` (${word.reading})` : "";
      const translation = word.translation ? ` = ${word.translation}` : "";
      return `- "${word.script}"${reading}${translation}`;
    })
    .join("\n");
}

function buildTopicList(topics) {
  return topics.map((topic) => `- ${topic}`).join("\n");
}

export function getDefaultGrammarTopics(language) {
  return DEFAULT_GRAMMAR_TOPICS[language] || [];
}

export function buildGeneratePhrasesPrompt({ language, words, count, level, style }) {
  const languageName = LANGUAGE_NAMES[language] || language;
  const readingSystem = READING_SYSTEMS[language] || "leitura";
  const scriptLabel = SCRIPT_LABELS[language] || "escrita";

  return `Voce e um professor experiente de ${languageName}.

Gere exatamente ${count} frases naturais e cotidianas para CADA palavra listada abaixo.
${buildLevelInstruction(level)}
${buildStyleInstruction(style)}

Palavras:
${buildWordList(words)}

Retorne APENAS um JSON valido (sem texto antes ou depois), no seguinte formato:
{
  "results": [
    {
      "word": "palavra_original",
      "phrases": [
        {
          "script": "frase em ${scriptLabel}",
          "reading": "leitura em ${readingSystem}",
          "translation": "traducao em portugues brasileiro"
        }
      ]
    }
  ]
}

Regras obrigatorias:
1. Cada frase DEVE conter a palavra indicada de forma natural.
2. Inclua a leitura completa em ${readingSystem} para cada frase.
3. Traduza todas as frases para portugues brasileiro.
4. Gere frases variadas, com contextos diferentes.
5. Use pontuacao e gramatica corretas.
6. Nao inclua explicacoes, apenas o JSON.`;
}

export function buildBatchUncoveredPrompt({ language, words, count, level, style }) {
  const languageName = LANGUAGE_NAMES[language] || language;
  const readingSystem = READING_SYSTEMS[language] || "leitura";
  const scriptLabel = SCRIPT_LABELS[language] || "escrita";
  const wordList = words.map((word) => word.script).join(", ");

  return `Voce e um professor experiente de ${languageName}.

As seguintes palavras ainda nao possuem frases de exemplo: ${wordList}

Gere exatamente ${count} frases naturais para CADA palavra usando contexto de estudo de idiomas.
${buildLevelInstruction(level)}
${buildStyleInstruction(style)}

Retorne APENAS um JSON valido (sem texto antes ou depois), no seguinte formato:
{
  "results": [
    {
      "word": "palavra",
      "phrases": [
        {
          "script": "frase em ${scriptLabel}",
          "reading": "leitura em ${readingSystem}",
          "translation": "traducao em portugues brasileiro"
        }
      ]
    }
  ]
}

Regras obrigatorias:
1. Cada frase DEVE conter a palavra indicada.
2. Inclua a leitura completa em ${readingSystem}.
3. Traduza para portugues brasileiro.
4. Use contextos variados para cada palavra.
5. Nao inclua explicacoes, apenas o JSON.`;
}

export function buildGenerateGrammarPrompt({ language, topics, count, level }) {
  const languageName = LANGUAGE_NAMES[language] || language;
  const effectiveTopics = Array.isArray(topics) && topics.length > 0
    ? topics
    : getDefaultGrammarTopics(language);
  const levelInstruction = level
    ? `O nivel alvo da gramatica e ${level}. Ajuste complexidade, vocabulario e exemplos para esse nivel.`
    : "Use um nivel intermediario adequado para estudo guiado.";

  return `Voce e um professor experiente de ${languageName}.

Para cada topico listado abaixo, gere ${count} ponto(s) de gramatica
com titulo, explicacao clara e exemplo pratico.
${levelInstruction}

Topicos:
${buildTopicList(effectiveTopics)}

Retorne APENAS um JSON valido (sem texto antes ou depois), no seguinte formato:
{
  "results": [
    {
      "topic": "topico_original",
      "grammar": [
        {
          "title": "titulo curto e descritivo",
          "explanation": "explicacao clara da regra gramatical em portugues brasileiro",
          "example": "exemplo em idioma original (leitura) = traducao em portugues"
        }
      ]
    }
  ]
}

Regras obrigatorias:
1. Explicacoes devem ser claras e didaticas, em portugues brasileiro.
2. Cada exemplo DEVE conter: frase no idioma original + leitura entre parenteses + traducao.
3. Use exemplos de situacoes cotidianas.
4. Nivel intermediario, sem ficar basico demais nem avancado demais.
5. Seja preciso gramaticalmente.
6. Nao inclua explicacoes fora do JSON.`;
}
