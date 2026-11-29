# Gengo (言語)

Aplicativo em português pensado para estudar qualquer idioma, com suporte atual a **japonês e mandarim**. Consulte uma palavra, organize seu vocabulário e revise o que aprendeu com flashcards de repetição espaçada.

[![CI](https://github.com/leonardokinouchi/gengo-project/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardokinouchi/gengo-project/actions/workflows/ci.yml)

## Começar a estudar

Na página inicial, selecione **Começar grátis** para criar uma conta com e-mail e senha ou **Entrar** para acessar sua conta. Com a sessão iniciada, a seção **Idiomas disponíveis** da home dá acesso direto a japonês e mandarim. Você também pode trocar de idioma dentro da área de estudo.

O plano Free inclui até 200 itens salvos e 10 solicitações de IA por dia UTC. Cada conta tem seu próprio acervo e progresso. A conta proprietária pode receber Pro sem cobrança e sem essas cotas.

O repositório público está acessível pelo botão **Ver no GitHub** da home. Você pode consultar o código e rodar o aplicativo no seu computador sem pagar pelo Gengo. [Repositório no GitHub](https://github.com/leonardokinouchi/gengo-project)

## O que dá para fazer

- Organizar palavras, frases, regras de gramática e textos por idioma.
- Consultar o JMdict para japonês e o CC-CEDICT para mandarim. A busca japonesa reconhece formas flexionadas como **買って** e procura a entrada **買う**. O Wikcionário japonês complementa a busca de formas literárias e clássicas.
- Revisar flashcards de palavras, frases e gramática. A avaliação de cada cartão ajusta a próxima data de revisão.
- Usar IA opcionalmente para gerar frases com o Codex CLI e exemplos de gramática com a OpenCode Zen.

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

1. Crie uma conta local na home.
2. Na área de **Japonês**, abra a seção **Palavras**.
3. Consulte **買う** e salve a palavra com leitura e tradução.
4. Abra **Revisão**, vire o cartão e avalie como foi lembrar da resposta. O Gengo calcula quando o cartão volta para a fila.

### Configuração opcional

Copie [`.env.example`](.env.example) para `.env.local` na raiz do projeto e preencha as variáveis que quiser usar.

| Variável | Uso |
| --- | --- |
| `OPENCODE_API_KEY` | Chave usada pelo servidor para gerar exemplos de gramática via OpenCode Zen. |
| `CODEX_CLI_PATH` | Caminho absoluto para um executável do Codex CLI. Em branco, o Gengo usa o CLI instalado pelo `npm ci`. |
| `GENGO_DATA_DIR` | Diretório absoluto do banco de dados. O padrão é `src/data/`. |

### Geração de frases com Codex CLI

O Gengo usa o Codex CLI para gerar frases a partir de palavras selecionadas ou do vocabulário sem exemplos. Depois de rodar `npm ci`, autentique o CLI com o mesmo usuário do sistema que executa o servidor do Gengo.

```bash
node node_modules/@openai/codex/bin/codex.js login
node node_modules/@openai/codex/bin/codex.js login status
```

Se você configurar `CODEX_CLI_PATH`, use esse executável para o login. Frases, gramática e seus respectivos provedores são opcionais. Dicionários e flashcards funcionam sem configurar esses serviços.

## Como o projeto é organizado

| Caminho | Responsabilidade |
| --- | --- |
| [`src/app`](src/app) | Páginas e rotas da API no Next.js App Router. |
| [`src/app/page.js`](src/app/page.js) e [`src/app/home.module.css`](src/app/home.module.css) | Conteúdo e estilos responsivos da página inicial. |
| [`src/app/favicon.ico`](src/app/favicon.ico) e [`public/manifest.json`](public/manifest.json) | Ícone da aba e configuração dos ícones instaláveis, armazenados em `public/`. |
| [`src/features/study`](src/features/study) | Interface e fluxo de estudo compartilhados entre idiomas. |
| [`src/lib/languages`](src/lib/languages) | Configuração de dicionário, níveis e rótulos de cada idioma. |
| [`src/lib/srs.js`](src/lib/srs.js) | Agendamento baseado em SM-2, com fases de aprendizado, revisão e reaprendizado. |
| [`src/lib/db.js`](src/lib/db.js) | Persistência local em SQLite. |
| [`test`](test) | Testes da desinflexão japonesa, do Wikcionário e do reconhecimento de vocabulário em frases. |

## Desenvolvimento

```bash
npm run lint
npm test
npm run build
node scripts/production-smoke.mjs
```

O GitHub Actions roda as mesmas verificações em pushes e pull requests. Depois que a CI passa na `main`, o workflow faz o [deploy na VPS](deploy/README.md). Os planos de evolução estão no [roadmap](ROADMAP.md). O projeto ainda não tem licença de reutilização definida.
