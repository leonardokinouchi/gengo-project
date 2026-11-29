# Spec: API de Geração de Frases via LLM

## Contexto

O Gengo é um app de estudo de idiomas (Mandarim/Japonês). O usuário adiciona palavras para estudar, mas muitas delas não possuem frases de exemplo associadas. Este spec define uma API que usa um provedor LLM para gerar frases automaticamente para palavras sem cobertura.

---

## 1. Endpoint

```
POST /api/ai/generate-phrases
```

---

## 2. Request

```json
{
  "language": "zh",
  "words": [
    { "script": "你好", "reading": "nǐ hǎo", "translation": "olá" },
    { "script": "谢谢", "reading": "xièxiè", "translation": "obrigado" }
  ],
  "count": 2
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `language` | `"zh" \| "ja"` | Sim | Idioma alvo |
| `words` | `Array<{script, reading?, translation?}>` | Sim | Palavras para gerar frases (max 10 por requisição) |
| `count` | `number` | Não | Frases por palavra (padrão: 2, máx: 5) |

---

## 3. Response

```json
{
  "ok": true,
  "results": [
    {
      "word": "你好",
      "phrases": [
        {
          "script": "你好，很高兴认识你。",
          "reading": "nǐ hǎo, hěn gāoxìng rènshi nǐ.",
          "translation": "Olá, prazer em conhecê-lo."
        },
        {
          "script": "你好，请问洗手间在哪里？",
          "reading": "nǐ hǎo, qǐngwèn xǐshǒujiān zài nǎlǐ?",
          "translation": "Olá, onde fica o banheiro?"
        }
      ]
    }
  ],
  "usage": {
    "wordsProcessed": 1,
    "phrasesGenerated": 2
  }
}
```

### Response em caso de erro

```json
{
  "ok": false,
  "message": "Limite de palavras excedido",
  "detail": "Máximo 10 palavras por requisição"
}
```

---

## 4. Comportamento

### 4.1 Seleção automática de palavras (modo batch)

Quando chamado sem `words`, a API busca automaticamente palavras do banco que não têm frases associadas:

```
POST /api/ai/generate-phrases
{
  "language": "zh",
  "count": 2
}
```

**Lógica:**
1. Busca todas as `words` com `language` compatível
2. Busca todas as `phrases` existentes
3. Identifica palavras cujo `script` não aparece em nenhuma frase
4. Gera frases para até 10 palavras não cobertas

### 4.2 Limite de rate

- Máximo 10 palavras por requisição
- Resposta 429 se exceder

### 4.3 Validação

- `language` deve ser `"zh"` ou `"ja"`
- `count` deve ser 1-5
- `words` deve ter 1-10 itens

---

## 5. Integração LLM

### 5.1 Provedor

- Execução pelo servidor com `codex exec` e o modelo `gpt-6-luna`.
- O CLI vem com a dependência `@openai/codex`. A variável opcional `CODEX_CLI_PATH` aponta para um executável alternativo.
- O usuário do sistema que roda o servidor deve autenticar o CLI. Veja o [passo a passo no README](README.md#geração-de-frases-com-codex-cli).

### 5.2 Prompt

```
Você é um professor de {language_name}. Gere {count} frases naturais e
cotidianas usando a palavra "{script}" ({reading} = {translation}).

Retorne APENAS um JSON válido no formato:
[
  { "script": "...", "reading": "...", "translation": "..." }
]

Regras:
- Frases devem ser de dificuldade intermediária
- Inclua a leitura em {reading_system}
- Tradução em português brasileiro
- Use a palavra de forma natural, não forçada
```

### 5.3 Variáveis do prompt

| Idioma | `{language_name}` | `{reading_system}` |
|--------|-------------------|---------------------|
| `zh` | Mandarim | pinyin |
| `ja` | Japonês | hiragana/katakana |

### 5.4 Parsing

- Passar o esquema JSON ao CLI com `--output-schema`.
- Ler o arquivo gravado por `--output-last-message` e validar o formato do resultado.

---

## 6. Arquivos criados

| Arquivo | Descrição |
|---------|-----------|
| `src/lib/ai-service.js` | Execução do Codex CLI e validação da resposta |
| `src/lib/ai-prompts.js` | Templates de prompts |
| `src/app/api/ai/generate-phrases/route.js` | Endpoint da API |

---

## 7. Funções em `ai-service.js`

```js
// Config
const PHRASE_MODEL = "gpt-6-luna"

// Funções públicas
generatePhrases({ language, words, count }) → { results, usage }
generateForUncoveredWords({ language, uncoveredWords, count }) → { results, usage }

// Interna
callCodexCli(prompt) → string (resposta JSON)
extractJSON(text) → objeto parsed
```

---

## 8. Segurança

- Autenticação do CLI no servidor.
- Rate limit: max 10 palavras/requisição
- Limite de 60 segundos por execução do CLI.

---

## 9. Fluxo no Frontend

```
1. Usuário clica "Gerar frases para palavras sem exemplos"
2. Frontend chama POST /api/ai/generate-phrases { language, count: 2 }
3. Backend identifica palavras não cobertas (computeWordCoverage)
4. Backend chama o Codex CLI
5. Backend retorna frases geradas
6. Frontend mescla com frases existentes via PUT /api/study-data
7. UI atualiza lista de frases
```

---

## 10. Exemplo de uso completo

### Request

```bash
curl -X POST http://localhost:3000/api/ai/generate-phrases \
  -H "Content-Type: application/json" \
  -d '{
    "language": "ja",
    "words": [
      { "script": "勉強", "reading": "べんきょう", "translation": "estudo" }
    ],
    "count": 2
  }'
```

### Response esperada

```json
{
  "ok": true,
  "results": [
    {
      "word": "勉強",
      "phrases": [
        {
          "script": "毎日日本語を勉強しています。",
          "reading": "まいにちにほんごを べんきょうしています。",
          "translation": "Estou estudando japonês todos os dias."
        },
        {
          "script": "勉強は楽しいですが、難しいです。",
          "reading": "べんきょうは たのしいですが、むずかしいです。",
          "translation": "Estudar é divertido, mas difícil."
        }
      ]
    }
  ],
  "usage": {
    "wordsProcessed": 1,
    "phrasesGenerated": 2
  }
}
```
