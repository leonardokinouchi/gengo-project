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

### Estudar com um agente via MCP

O próprio Next.js serve as 15 ferramentas por **Streamable HTTP** em `/mcp`. A rota usa o runtime Node.js e chama as operações do Gengo em memória, no mesmo processo e porta do app. A configuração `.codex/config.toml` continua oferecendo stdio para clientes locais que preferem esse transporte.

#### Conectar por HTTP

No Codex Desktop, adicione um servidor Streamable HTTP com a URL `http://127.0.0.1:3010/mcp`. Deixe a credencial Bearer em branco e selecione **Autenticar**. Confira a conta na página do Gengo e aprove a conexão. No Codex CLI, use `codex mcp login gengo_teste` se esse for o nome da entrada HTTP. O acesso expira em 30 dias. Para renová-lo, autentique novamente.

#### Verificar o HTTP ou usar uma credencial manual

Na raiz do projeto, inicie o app com `npm run dev -- --hostname 127.0.0.1 --port 3010`. Em outro terminal, execute os dois comandos abaixo e conclua a autorização no navegador antes do segundo.

```bash
npm run mcp:login -- http://127.0.0.1:3010
npm run mcp:check
```

O cliente de verificação usa a credencial salva para listar ferramentas e consultar `overview` em `http://127.0.0.1:3010/mcp`. Ele termina após a leitura e não imprime dados de estudo nem segredos. Se o Gengo já estiver aberto, use a origem exata dele no login. Mantenha o mesmo nome de host usado pelo navegador para aproveitar a sessão. A porta 3010 é apenas um exemplo.

Em um cliente Streamable HTTP que aceite autenticação personalizada, use a URL do Gengo seguida de `/mcp` e envie `Authorization: Bearer <credencial MCP>` em cada requisição. Forneça o segredo por configuração privada. Cookies de login não autorizam essa rota. A rota `/api/mcp` é exclusiva do fluxo de autorização.

O transporte é sem estado, com respostas JSON a POST e sem canal SSE independente. Abrir a URL com GET retorna 405. POST sem credencial válida retorna 401 com a URL dos metadados de descoberta OAuth. Host ou origem não permitidos retornam 403. Sem `GENGO_ORIGIN`, o endpoint aceita somente hosts de loopback. O fluxo OAuth do Gengo aceita retornos locais, usa PKCE S256 e emite credenciais revogáveis sem refresh token. Para o [ChatGPT Web](https://developers.openai.com/plugins/build/app-quickstart) seriam necessários um endpoint HTTPS público e suporte ao retorno desse cliente.

#### Autorizar e revogar

1. Rode `npm run mcp:login` na raiz com o Gengo local em execução em `http://localhost:3000`. Para outra porta ou um servidor com esta versão instalada, use `npm run mcp:login -- https://seu-dominio`. Fora do loopback, HTTPS é obrigatório. Configure `GENGO_ORIGIN` no servidor com a origem exata, sem barra final.
2. O navegador padrão abre a página de autorização. Se preferir escolher o navegador, execute `npm run mcp:login -- --no-open` e abra o endereço impresso no terminal no mesmo computador. Entre no Gengo se solicitado. Confira o domínio, a conta e os oito caracteres do terminal antes de clicar em **Autorizar agente**. A solicitação termina após três minutos. Confira a confirmação no terminal.
3. Abra uma sessão do agente na raiz. Experimente pedir “Adicione 猫, ねこ, gato ao japonês. Depois faça uma revisão comigo, um cartão por vez. Espere minha resposta antes de revelar o verso e peça minha nota”.
4. Para desligar o agente, use **Configurações → Gerenciar conexões MCP → Revogar acesso** ou rode `npm run mcp:logout`. O comando também remove a credencial local. Para renovar ou trocar de conta, rode o logout seguido de um novo login. O login do navegador é independente.

O agente recebe acesso de estudo por 30 dias, inclusive para excluir itens e consumir a cota de IA. Só autorize clientes confiáveis. A credencial fica em texto simples na pasta privada `~/.gengo/`, em arquivo separado por caminho do projeto. Proteja essa pasta com as permissões do seu usuário. O banco guarda apenas o hash da credencial. Para migrar da versão anterior, remova o antigo `.env.mcp` privado após encerrar a sessão antiga. O cliente ignora `GENGO_MCP_SESSION`.

Outros clientes podem iniciar `node scripts/gengo-mcp.mjs` na raiz ou usar `npm run --silent mcp`. Um gerenciador de segredos também pode fornecer `GENGO_MCP_URL` e `GENGO_MCP_TOKEN` juntos ao processo. O cliente lê a credencial a cada operação. A abertura do navegador ocorre somente ao executar o comando de login.

#### Por que autorizar no navegador

Um token pessoal gerado no painel exigiria copiar um segredo. A autorização no navegador reaproveita a sessão e mantém o painel para revogação. O [MCP Authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) separa stdio e HTTP. O fluxo próprio entre o utilitário local e a API do Gengo usa retorno em porta aleatória de `127.0.0.1` conforme a [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html#section-7.3), estado aleatório e [PKCE S256](https://www.rfc-editor.org/rfc/rfc7636.html#section-4). O navegador devolve somente um código de uso único válido por 60 segundos e o estado. O terminal troca o código diretamente com o servidor. O Gengo não implementa um provedor OAuth genérico. O [Device Authorization](https://www.rfc-editor.org/rfc/rfc8628.html) seria uma opção para máquinas sem navegador ou retorno local.

| Tarefa | Ferramentas |
| --- | --- |
| Consultar progresso e buscar cartões | `overview`, `list_cards` |
| Criar, editar e excluir cartões | `save_words`, `save_phrases`, `save_grammar`, `delete_card` |
| Revisar | `review_queue`, `rate_card` |
| Estudar textos, poemas e músicas | `list_texts`, `save_text`, `annotate_text`, `delete_text` |
| Pesquisar e gerar sugestões | `dictionary`, `generate_phrases`, `generate_grammar` |

Use `language` igual a `ja` ou `zh`. Para avaliar, envie `section`, `id` e `reviewRevision` recebidos da fila e a nota `again`, `hard`, `good` ou `easy`. Consulte a fila novamente após cada nota ou conflito. As ferramentas de IA usam a configuração e as cotas do Gengo. Salve as sugestões escolhidas com as ferramentas de cartões. Som e volume pertencem ao navegador.

### Verificar os fluxos

Rode `npm test`, `npm run lint`, `npm run build` e `npm run test:flows`. O último comando usa a build de produção, um banco temporário, um cliente MCP e o Chrome instalado. Defina `GENGO_BROWSER=msedge` para usar o Edge. Os testes simulam as consultas externas aos dicionários e geradores. A opção `GENGO_TEST_CODEX=1` ativa uma geração real de frases no teste de produção.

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
