# Gengo (言語)

Aplicativo em português para estudar japonês e mandarim. Você pode consultar uma palavra, adicioná-la ao seu vocabulário e depois revisá-la com flashcards.

## O que dá para fazer

- Gerenciar vocabulário, frases e regras de gramática por idioma.
- Revisar flashcards com repetição espaçada baseada em SM-2, com fases de aprendizado, revisão e reaprendizado.
- Buscar em CC-CEDICT para mandarim e JMdict para japonês. A busca japonesa tenta recuperar a forma de dicionário de uma palavra flexionada. Por exemplo, os testes cobrem a transformação de 買って em 買う. O Wikcionário japonês complementa a busca para formas literárias e clássicas.
- Criar uma biblioteca de textos e usar IA opcionalmente para gerar frases, exercícios de gramática e traduções.

## Como rodar

Use Node.js 24 e npm. Na raiz do projeto, execute:

```bash
npm ci
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) e escolha japonês ou mandarim. O app cria um banco SQLite vazio no primeiro uso. As consultas ao dicionário dependem de acesso à internet.

Para habilitar os recursos de IA, copie `.env.example` para `.env.local` e preencha `OPENCODE_API_KEY` com sua chave da OpenCode. A chave é lida no servidor. Cadastros, flashcards e dicionários funcionam sem ela.

Por padrão, os dados ficam em `src/data/`. Para usar outro local, defina `GENGO_DATA_DIR` com um caminho absoluto. Faça backup do banco antes de alterar esse caminho.

## Arquitetura

- **Next.js e React** para as páginas, a interface de estudo compartilhada e as rotas da API.
- **SQLite e better-sqlite3** para persistência local, com WAL e separação dos registros por idioma.
- **Tailwind CSS** para a interface e **Node.js Test Runner** para os testes de desinflexão, busca e cobertura de vocabulário.

A instância foi projetada para uso pessoal. Para oferecer acesso pela internet, proteja as rotas de leitura e escrita. A API atual usa um banco compartilhado e não autentica usuários.

## Verificações

```bash
npm run lint
npm test
npm run build
```

O GitHub Actions executa essas verificações em pushes e pull requests. Veja o [roadmap](ROADMAP.md) para acompanhar as próximas melhorias. O código do Gengo está publicado para consulta e ainda não tem uma licença de reutilização definida.
