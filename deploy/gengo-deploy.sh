#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly root=/var/www/gengo
readonly current="$root/current"
readonly shared="$root/shared"
readonly repo=https://github.com/leonardokinouchi/gengo-project.git
readonly app=gengo
readonly port=3003

if [[ ! ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
  echo "Uso: deploy <commit da main>" >&2
  exit 2
fi
readonly revision="${BASH_REMATCH[1]}"

exec 9>"$shared/gengo-deploy.lock"
flock -w 120 9

previous=$(readlink -f "$current")
test -d "$previous/.next"
test -s "$shared/.env.production"
previous_status=$(curl --silent --max-time 5 --output /dev/null --write-out '%{http_code}' \
  'http://127.0.0.1:3003/api/study-data?language=ja')
[[ "$previous_status" == 200 || "$previous_status" == 401 ]]
previous_node=$(pm2 jlist | python3 -c '
import json, sys
print(next(app["pm2_env"]["exec_interpreter"] for app in json.load(sys.stdin) if app["name"] == "gengo"))
')
test -x "$previous_node"

release=$(mktemp -d "$root/releases/${revision:0:12}.XXXXXX")
activated=0

point_current() {
  local temp_link="$root/.current.$$.tmp"
  ln -s "$1" "$temp_link" && mv -Tf "$temp_link" "$current"
}

start_app() {
  GENGO_DATA_DIR="$shared/data" NODE_ENV=production pm2 start \
    "$current/node_modules/next/dist/bin/next" --name "$app" \
    --cwd "$current" --interpreter "$1" --kill-timeout 15000 \
    --max-memory-restart 750M --time -- start --hostname 127.0.0.1 --port "$port"
}

healthy() {
  local url="http://127.0.0.1:$port"
  local status="$1"
  local attempt
  for ((attempt = 1; attempt <= 20; attempt++)); do
    if curl --fail --silent --max-time 3 --output /dev/null "$url/" &&
       [[ $(curl --silent --max-time 3 --output /dev/null --write-out '%{http_code}' "$url/api/study-data?language=ja") == "$status" ]] &&
       [[ $(curl --silent --max-time 3 --output /dev/null --write-out '%{http_code}' "$url/api/study-data?language=zh") == "$status" ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

finish() {
  local status=$?
  trap - EXIT HUP INT TERM
  if (( status != 0 && activated )); then
    echo "Falha na nova versão. Restaurando a versão anterior." >&2
    pm2 delete "$app" >/dev/null || true
    if point_current "$previous" && start_app "$previous_node" >/dev/null && healthy "$previous_status" && pm2 save >/dev/null; then
      echo "Versão anterior restaurada."
    else
      echo "A recuperação automática falhou. Verifique o PM2 na VPS." >&2
    fi
  fi
  exit "$status"
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

git -C "$release" init -q
git -C "$release" fetch --quiet --depth=1 "$repo" refs/heads/main
if [[ $(git -C "$release" rev-parse FETCH_HEAD) != "$revision" ]]; then
  echo "O commit solicitado já não é o HEAD de main." >&2
  exit 1
fi
git -C "$release" checkout --quiet --detach "$revision"

cd "$release"
set +u
export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh"
nvm use --silent
set -u
node_path=$(command -v node)

npm ci --no-audit --prefer-offline
DEPLOYMENT_VERSION="$revision" GENGO_DATA_DIR="$release/.build-data" npm run build
install -m 600 "$shared/.env.production" "$release/.env.production"

mkdir -p "$shared/backups"
backup=$(mktemp -d "$shared/backups/gengo-${revision:0:12}.XXXXXX")
activated=1
pm2 delete "$app" >/dev/null
python3 - "$shared/data" "$backup" <<'PY'
from contextlib import closing
from pathlib import Path
import os
import shutil
import sqlite3
import sys

data, backup = (Path(value) for value in sys.argv[1:])
legacy = data / "study-guide.db"
owner = data / "users" / "owner.sqlite3"

def copy_database(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=10)) as db:
        with closing(sqlite3.connect(destination)) as out:
            db.backup(out)
            if out.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise RuntimeError("O backup SQLite falhou na verificação.")

sources = [legacy, data / "accounts.sqlite3", *sorted((data / "users").glob("*.sqlite3"))]
for source in sources:
    if source.is_file():
        copy_database(source, backup / source.relative_to(data))

if not owner.exists() and legacy.is_file():
    owner.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    temporary = owner.with_suffix(".pending")
    shutil.copyfile(backup / legacy.name, temporary)
    temporary.chmod(0o600)
    os.replace(temporary, owner)
    print("O acervo legado foi reservado para a conta proprietária.")
PY

point_current "$release"
start_app "$node_path" >/dev/null
healthy 401
pm2 save >/dev/null
activated=0
echo "Gengo publicado no commit $revision."
