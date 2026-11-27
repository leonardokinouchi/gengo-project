# Deploy do Gengo

O [workflow CI/CD](../.github/workflows/ci.yml) roda lint, testes e build. Após um push verificado na `main`, o job de produção entra por SSH e solicita a publicação do commit. Pull requests executam somente as verificações.

## Configuração do servidor

- Instale [gengo-deploy.sh](gengo-deploy.sh) como `/usr/local/sbin/gengo-deploy`, executável e gravável apenas pelo administrador.
- Use uma chave SSH exclusiva do GitHub Actions. Na VPS, a entrada correspondente em `authorized_keys` usa `restrict,command="/usr/local/sbin/gengo-deploy"`. O script aceita apenas o comando `deploy` com o SHA atual da `main`.
- Configure os segredos `VPS_HOST`, `VPS_SSH_KEY` e `VPS_KNOWN_HOSTS` no ambiente `production` do GitHub. Use a chave pública de host obtida pela sessão SSH de administração já confiável.
- O script usa a instalação existente do PM2 e o Node definido em `.nvmrc` via NVM. A configuração e o SQLite ficam em `/var/www/gengo/shared`.

## O que acontece na publicação

O servidor baixa o commit para um diretório novo, instala as dependências e compila com um banco temporário. Antes de trocar a versão ativa, a VPS copia o `.env.production` compartilhado e faz um backup consistente do SQLite em `shared/backups/`.

Por fim, o script aponta `current` para a nova release e reinicia o processo `gengo` no PM2. Se a página inicial ou as consultas de estudo falharem, ele religa a versão anterior e sinaliza erro no GitHub Actions. Os backups e as releases são mantidos na VPS.

Mudanças no script de deploy devem ser revisadas e reinstaladas pelo administrador da VPS. O workflow usa a cópia instalada no servidor.
