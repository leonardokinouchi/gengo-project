# Gengo (言語)

Aplicativo em português pensado para estudar qualquer idioma, com suporte atual a **japonês e mandarim**. Consulte uma palavra, organize seu vocabulário e revise o que aprendeu com flashcards de repetição espaçada.

[![CI](https://github.com/leonardokinouchi/gengo-project/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardokinouchi/gengo-project/actions/workflows/ci.yml)

## O que dá para fazer

- Organizar palavras, frases, regras de gramática e textos por idioma.
- Consultar o JMdict para japonês e o CC-CEDICT para mandarim. A busca japonesa reconhece formas flexionadas como **買って** e procura a entrada **買う**. O Wikcionário japonês complementa a busca de formas literárias e clássicas.
- Revisar flashcards de palavras, frases e gramática. A avaliação de cada cartão ajusta a próxima data de revisão.
- Usar IA opcionalmente para gerar frases e exemplos de gramática ou traduzir textos.

## Rodar localmente

Use **Node.js 24** e **npm**. Clone o repositório e inicie o servidor:

```bash
git clone https://github.com/leonardokinouchi/gengo-project.git
cd gengo-project
npm ci
npm run dev
```

Abra [localhost:3000](http://localhost:3000). O SQLite é criado no primeiro uso. A consulta aos dicionários precisa de internet.

### Experimente uma primeira revisão

1. Escolha **Japonês** e abra a seção **Palavras**.
2. Consulte **買う** e salve a palavra com leitura e tradução.
3. Abra **Revisão**, vire o cartão e avalie como foi lembrar da resposta. O Gengo calcula quando o cartão volta para a fila.

### Configuração opcional

Copie [`.env.example`](.env.example) para `.env.local` na raiz do projeto e preencha as variáveis que quiser usar.

| Variável | Uso |
| --- | --- |
| `OPENCODE_API_KEY` | Habilita a geração e tradução com IA pela OpenCode. A chave é lida no servidor. Os dicionários e flashcards funcionam com o campo vazio. |
| `GENGO_DATA_DIR` | Diretório absoluto do banco de dados. O padrão é `src/data/`. |

## Como o projeto é organizado

| Caminho | Responsabilidade |
| --- | --- |
| [`src/app`](src/app) | Páginas e rotas da API no Next.js App Router. |
| [`src/features/study`](src/features/study) | Interface e fluxo de estudo compartilhados pelos dois idiomas. |
| [`src/lib/languages`](src/lib/languages) | Configuração de dicionário, níveis e rótulos de cada idioma. |
| [`src/lib/srs.js`](src/lib/srs.js) | Agendamento baseado em SM-2, com fases de aprendizado, revisão e reaprendizado. |
| [`src/lib/db.js`](src/lib/db.js) | Persistência local em SQLite. |
| [`test`](test) | Testes da desinflexão japonesa, do Wikcionário e do reconhecimento de vocabulário em frases. |

Cada conta tem seu próprio acervo, progresso e banco de estudo. O cadastro usa e-mail e senha, sem envio de mensagens nesta versão. O plano Free permite até 200 itens salvos e 10 solicitações de IA por dia UTC. A conta proprietária pode receber Pro sem cobrança e sem essas cotas.

## Desenvolvimento

```bash
npm run lint
npm test
npm run build
node scripts/production-smoke.mjs
```

O GitHub Actions roda as mesmas verificações em pushes e pull requests. Depois que a CI passa na `main`, o workflow faz o [deploy na VPS](deploy/README.md). Os planos de evolução estão no [roadmap](ROADMAP.md). O projeto ainda não tem licença de reutilização definida.
