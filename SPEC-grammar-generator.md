# Spec: API de Geração de Gramática via LLM

## Contexto

O módulo de gramática do Gengo permite ao usuário salvar "pontos de gramática" com título, explicação e exemplo. Atualmente, todos são adicionados manualmente. Este spec define uma API que usa o provedor LLM (OpenCode Zen / DeepSeek V4 Flash Free) para gerar automaticamente conteúdos de gramática para o idioma em estudo.

---

## 1. Endpoint

```
POST /api/ai/generate-grammar
```

---

## 2. Request

### Modo 1 — Com tópicos específicos

```json
{
  "language": "ja",
  "topics": [
    "partícula は (wa) - tópico da frase",
    "partícula が (ga) - sujeito"
  ],
  "count": 2
}
```

### Modo 2 — Auto-descoberta (sem tópicos)

```json
{
  "language": "zh",
  "count": 3
}
```

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `language` | `"zh" \| "ja"` | Sim | Idioma alvo |
| `topics` | `string[]` | Não | Tópicos para gerar gramática (max 5). Se omitido, gera gramática básica do idioma |
| `count` | `number` | Não | Gramáticas por tópico (padrão: 1, máx: 3) |

---

## 3. Response

```json
{
  "ok": true,
  "results": [
    {
      "topic": "partícula は (wa) - tópico da frase",
      "grammar": [
        {
          "title": "は (wa) - Marcador de tópico",
          "explanation": "A partícula は indica o tópico da frase, não o sujeito. É usada para introduzir sobre o que se está falando. Ex: 私は学生です = Eu sou estudante (sobre mim, sou estudante).",
          "example": "私はコーヒーが好きです。(Watashi wa koohii ga suki desu.) = Eu gosto de café."
        }
      ]
    }
  ],
  "usage": {
    "topicsProcessed": 1,
    "grammarGenerated": 1
  }
}
```

### Response em caso de erro

```json
{
  "ok": false,
  "message": "Falha ao gerar gramática",
  "detail": "Motivo do erro"
}
```

---

## 4. Comportamento

### 4.1 Anti-repetição (híbrido)

A API usa duas camadas para evitar gramática duplicada:

**Camada 1 — Prompt proativo (pré-filtro)**
- Antes de chamar o LLM, busca todos os títulos de gramática existentes no banco
- Inclui a lista de títulos existentes no prompt com instrução para NÃO repetir
- Se todos os tópicos padrão já existem, retorna erro amigável

**Camada 2 — Validação pós-geração**
- Após receber a resposta do LLM, compara cada título retornado com os existentes
- Normaliza títulos para comparação (lowercase, sem pontuação, trimmed)
- Remove duplicatas internas (LLM pode gerar o mesmo título duas vezes)
- Remove itens que já existem no banco
- Se nenhum item restar após filtros, retorna `{ ok: true, results: [], message: "..." }`

**Fluxo:**
```
1. Buscar gramática existente do banco → existingTitles
2. Filtrar topics para remover os que já cobrem existingTitles
3. Se nenhum topic restante → retornar vazio com mensagem
4. Montar prompt com existingTitles na seção "NÃO REPITA"
5. Chamar LLM
6. Validar cada título retornado contra existingTitles
7. Filtrar duplicatas internas e externas
8. Retornar apenas gramática nova
```

### 4.2 Modo tópicos específicos

Quando `topics` é fornecido, gera gramática para cada tópico listado (após filtro anti-repetição).

### 4.3 Modo auto-descoberta

Quando `topics` é omitido, a API gera automaticamente tópicos fundamentais do idioma:

- **Mandarim (zh):** は/が, 了, 的, 在, 吗, 也, 都, 会, 要, 就
- **Japonês (ja):** は/が, を/に/で, ます, て form, ない form, たい form, から/ので, よ/ね, も, と

### 4.4 Validação

- `language` deve ser `"zh"` ou `"ja"`
- `topics` max 5 itens
- `count` deve ser 1-3

---

## 5. Integração LLM

### 5.1 Provedor

- **API:** OpenCode Zen
- **Modelo:** `deepseek-v4-flash-free`
- **Base URL:** `https://opencode.ai/zen/v1`

### 5.2 Prompt

```
Você é um professor experiente de {language_name}.

Para cada tópico listado abaixo, gere {count} ponto(s) de gramática
com título, explicação clara e exemplo prático.

TÓPICOS PARA GERAR:
{topic_list}

⚠️ IMPORTANTE - NÃO REPITA os seguintes títulos que JÁ EXISTEM:
{existing_titles_list}

Se um tópico já existe completamente, NÃO gere gramática para ele.
Vá para o próximo tópico.

Retorne APENAS um JSON válido (sem texto antes ou depois), no seguinte formato:
{
  "results": [
    {
      "topic": "tópico_original",
      "grammar": [
        {
          "title": "título curto e descritivo (DIFERENTE dos que já existem)",
          "explanation": "explicação clara da regra gramatical em português brasileiro",
          "example": "exemplo em idioma original (leitura) = tradução em português"
        }
      ]
    }
  ]
}

Regras obrigatórias:
1. Explicações devem ser claras e didáticas, em português brasileiro
2. Cada exemplo DEVE conter: frase no idioma original + leitura entre parênteses + tradução
3. Use exemplos de situações cotidianas
4. Nível intermediário (não muito básico, não avançado demais)
5. Seja preciso gramaticalmente
6. NÃO inclua explicações fora do JSON
7. NÃO gere gramática com títulos iguais ou muito similares aos que já existem
```

### 5.3 Variáveis do prompt

| Idioma | `{language_name}` | Tópicos padrão |
|--------|-------------------|----------------|
| `zh` | Mandarim | は/が, 了, 的, 在, 吗, 也, 都, 会, 要, 就 |
| `ja` | Japonês | は/が, を/に/で, ます, て form, ない form, たい form, から/ので, よ/ね, も, と |

---

## 6. Arquivos a criar

| Arquivo | Descrição |
|---------|-----------|
| `src/app/api/ai/generate-grammar/route.js` | Endpoint da API com lógica anti-repetição |

### Arquivos a modificar

| Arquivo | Mudança |
|---------|---------|
| `src/lib/ai-prompts.js` | Adicionar `buildGenerateGrammarPrompt()` com parâmetro `existingTitles` |
| `src/lib/ai-service.js` | Adicionar `generateGrammar()` com lógica de filtro pós-geração |

---

## 7. Funções em `ai-service.js`

```js
// Função principal
generateGrammar({ language, topics, count, existingTitles }) → { results, usage }

// Internas
normalizeTitleForComparison(title) → string (lowercase, sem pontuação)
filterDuplicateGrammar(results, existingTitles) → results filtrados
```

---

## 8. Fluxo no Frontend

```
1. Usuário clica "Gerar gramática" na tab de gramática
2. Frontend chama POST /api/ai/generate-grammar { language, count: 1 }
3. Backend busca gramática existente no banco → existingTitles
4. Backend filtra tópicos que já existem
5. Backend chama OpenCode Zen com prompt incluindo existingTitles
6. Backend valida e filtra duplicatas pós-geração
7. Backend retorna gramáticas novas
8. Frontend mostra preview com título/explicação/exemplo
9. Usuário confirma → gramática é adicionada via PUT /api/study-data
10. UI atualiza lista de gramática
```

---

## 9. Lógica de Normalização de Títulos

Para comparação eficaz, títulos são normalizados:

```js
function normalizeTitleForComparison(title) {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")  // Remove acentos
    .replace(/[^\w\s]/g, "")           // Remove pontuação
    .replace(/\s+/g, " ")              // Normaliza espaços
    .trim();
}
```

**Exemplos:**
- `"は (wa) - Marcador de tópico"` → `"は wa marcador de topico"`
- `"が (ga) - Marcador de sujeito"` → `"ga marcador de sujeito"`

Se `normalizeTitle(newTitle) === normalizeTitle(existingTitle)`, é duplicata.

---

## 9. Exemplo de uso completo

### Request

```bash
curl -X POST http://localhost:3000/api/ai/generate-grammar \
  -H "Content-Type: application/json" \
  -d '{
    "language": "ja",
    "topics": ["partícula は (wa) - tópico", "partícula が (ga) - sujeito"],
    "count": 1
  }'
```

### Response esperada

```json
{
  "ok": true,
  "results": [
    {
      "topic": "partícula は (wa) - tópico",
      "grammar": [
        {
          "title": "は (wa) - Marcador de tópico",
          "explanation": "A partícula は indica o tópico da frase, ou seja, 'sobre o que' se está falando. Não confunda com o sujeito gramatical (que é marcado por が). Ex: 私は学生です = Sobre mim, sou estudante.",
          "example": "私は毎日日本語を勉強しています。(Watashi wa mainichi nihongo wo benkyou shiteimasu.) = Eu estou estudando japonês todos os dias."
        }
      ]
    },
    {
      "topic": "partícula が (ga) - sujeito",
      "grammar": [
        {
          "title": "が (ga) - Marcador de sujeito",
          "explanation": "A partícula が marca o sujeito gramatical da frase, especialmente quando se identifica ou enfatiza quem/qual faz a ação. É usada com verbos de existência, adjetivos e em perguntas com interrogativos.",
          "example": "誰が来ましたか？田中さんが来ました。(Dare ga kimashita ka? Tanaka-san ga kimashita.) = Quem veio? O Sr. Tanaka veio."
        }
      ]
    }
  ],
  "usage": {
    "topicsProcessed": 2,
    "grammarGenerated": 2
  }
}
```
