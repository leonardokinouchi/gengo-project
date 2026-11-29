# Deploy do Gengo

O [workflow CI/CD](../.github/workflows/ci.yml) roda lint, testes e build. Após um push verificado na `main`, o job de produção entra por SSH e solicita a publicação do commit. Pull requests executam somente as verificações.

## Configuração do servidor

- Instale [gengo-deploy.sh](gengo-deploy.sh) como `/usr/local/sbin/gengo-deploy`, executável e gravável apenas pelo administrador.
- Use uma chave SSH exclusiva do GitHub Actions. Na VPS, a entrada correspondente em `authorized_keys` usa `restrict,command="/usr/local/sbin/gengo-deploy"`. O script aceita apenas o comando `deploy` com o SHA atual da `main`.
- Configure os segredos `VPS_HOST`, `VPS_SSH_KEY` e `VPS_KNOWN_HOSTS` no ambiente `production` do GitHub. Use a chave pública de host obtida pela sessão SSH de administração já confiável.
- O script usa a instalação existente do PM2 e o Node definido em `.nvmrc` via NVM. A configuração e o SQLite ficam em `/var/www/gengo/shared`.

## O que acontece na publicação

O servidor baixa o commit para um diretório novo, instala as dependências e compila com um banco temporário. Antes de trocar a versão ativa, a VPS copia o `.env.production` compartilhado e faz um backup consistente do SQLite em `shared/backups/`.

Por fim, o script aponta `current` para a nova release e reinicia o processo `gengo` no PM2. O teste exige HTTP 200 na Home e 401 nas APIs privadas sem sessão. Se o teste falhar, o script religa a versão anterior. Os backups e as releases ficam na VPS.

Mudanças no script de deploy devem ser revisadas e reinstaladas pelo administrador da VPS. O workflow usa a cópia instalada no servidor.

Para habilitar a geração de frases, autentique o Codex CLI com o mesmo usuário do sistema que executa o Gengo no PM2. O aplicativo usa o CLI da própria release por padrão. Se usar um executável alternativo, defina `CODEX_CLI_PATH` no `.env.production` compartilhado. Para habilitar a geração de gramática, configure `OPENCODE_API_KEY` nesse mesmo arquivo. [Configuração local e comandos de autenticação](../README.md#geração-de-frases-com-codex-cli)

JMdict e CC-CEDICT ficam em `shared/data/dictionaries/` e são reutilizados após reiniciar o Gengo. O app tenta atualizar uma cópia com mais de 24 horas em segundo plano e só a substitui após ler e validar o arquivo novo. A API externa do Wikcionário é consultada separadamente.

## Conta proprietária e TLS

Na primeira publicação com contas, o script reserva uma cópia do banco legado em `shared/data/users/owner.sqlite3`. O legado permanece disponível para recuperação. `GENGO_OWNER_EMAIL` reserva o endereço do administrador, e `GENGO_OWNER_SETUP_HASH` recebe o SHA-256 de um código aleatório mantido na VPS. O proprietário escolhe a senha em `/cadastro?ativar=1` e informa o código. O código deixa de servir para cadastro assim que a conta é criada.

Aponte o DNS do subdomínio para a VPS. Use [gengo-http.conf](nginx/gengo-http.conf) para o desafio ACME e o redirecionamento, e [gengo-https.conf](nginx/gengo-https.conf) depois de emitir o certificado. Defina a origem HTTPS em `GENGO_ORIGIN` e mantenha o Next.js escutando apenas em `127.0.0.1`.
