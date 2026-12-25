#!/bin/sh
# Puts the last commit on the server: checks, builds and tries it here, packs the image there, saves
# the database, switches, and goes back to the version before if the new one doesn't come up.
#   pnpm run deploy            the site
#   pnpm run deploy --seed     and the dictionary and questions in data/
# DEPLOY_HOST (as ssh knows it) and DEPLOY_DIR are in .env.
set -eu
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
: "${DEPLOY_HOST:?}" "${DEPLOY_DIR:?}"

if [ -n "$(git status --porcelain)" ]; then
  echo "还有没提交的改动，先提交" >&2
  exit 1
fi
version=$(git rev-parse --short=12 HEAD)

echo "== 检查和构建 $version"
pnpm check
# Builds it, too.
pnpm e2e

echo "== 打包"
stage=$(mktemp -d)
trap '/bin/rm -rf "$stage"' EXIT
git archive HEAD package.json pnpm-lock.yaml pnpm-workspace.yaml server shared db/migrations \
  scripts/seed.ts scripts/lexicon.ts scripts/stats.ts scripts/memory.ts scripts/person.ts | tar -x -C "$stage"
mkdir -p "$stage/build" && cp -R build/client "$stage/build/client"
cp deploy/Dockerfile "$stage/"
# Real files instead of pnpm's links, which don't survive the way.
(cd "$stage" && pnpm install --prod --frozen-lockfile --ignore-scripts --node-linker=hoisted --reporter=silent)
find "$stage" -name "*.test.ts" -delete
COPYFILE_DISABLE=1 tar -C "$stage" -czf - . |
  ssh "$DEPLOY_HOST" "docker build -q -t wordtower:$version - >/dev/null"
scp -q deploy/compose.yml "$DEPLOY_HOST:$DEPLOY_DIR/compose.yml"
case " $* " in *" --seed "*)
  ssh "$DEPLOY_HOST" "mkdir -p '$DEPLOY_DIR/data/bank'"
  scp -q data/words.jsonl "$DEPLOY_HOST:$DEPLOY_DIR/data/"
  scp -q data/bank/*.jsonl "$DEPLOY_HOST:$DEPLOY_DIR/data/bank/"
  ;;
esac

echo "== 切换"
ssh "$DEPLOY_HOST" sh -s -- "$DEPLOY_DIR" "$version" "$*" <<'REMOTE'
set -eu
cd "$1"
version=$2
# Not there at all when empty: ssh hands on one line.
seed=${3:-}
before=$(sed -n 's/^VERSION=//p' .version 2>/dev/null || true)
compose() { docker compose --env-file .version "$@"; }

# What is there now, kept five deep.
if [ -n "$before" ]; then
  mkdir -p backups
  postgres=$(docker ps --format '{{.Names}}' | grep -m1 '^1Panel-postgresql')
  docker exec "$postgres" sh -c 'pg_dump -U "$POSTGRES_USER" -Fc wordtower' > "backups/$(date +%Y%m%d-%H%M%S)-$before.dump"
  ls -t backups/*.dump | tail -n +6 | xargs -r rm --
fi

case " $seed " in *" --seed "*)
  docker run --rm --network 1panel-network --env-file .env -v "$PWD/data:/app/data:ro" "wordtower:$version" node scripts/seed.ts
  ;;
esac

echo "VERSION=$version" > .version
if ! compose up -d --wait --wait-timeout 60 --remove-orphans; then
  docker logs --tail 40 wordtower || true
  if [ -n "$before" ]; then
    echo "VERSION=$before" > .version
    compose up -d --wait --wait-timeout 60 || {
      echo "$before 也没有起来：看上面的日志，要不要恢复备份见 docs/deploy.md" >&2
      exit 1
    }
    echo "新版本没有起来，已经换回 $before" >&2
  fi
  exit 1
fi
# The one before stays, to go back to.
docker images wordtower --format '{{.Tag}}' | grep -vxF -e "$version" -e "${before:-$version}" | sed 's/^/wordtower:/' | xargs -r docker rmi >/dev/null
REMOTE

echo "== 看看外面能不能打开"
url=$(ssh "$DEPLOY_HOST" "sed -n 's/^PUBLIC_URL=//p' '$DEPLOY_DIR/.env'")
look() { curl -fsS --max-time 20 "$url$1"; }
# The page of this very build, the script it starts with, and something out of the database.
script=$(grep -o '/assets/entry[^"]*\.js' build/client/index.html | head -n 1)
look / | grep -qF "$script" && look "$script" >/dev/null && look /api/daily | grep -q '"ranking"' || {
  # Another version would be no easier to reach.
  echo "容器是好的，但外面打开不对：看反向代理，和 docker logs wordtower" >&2
  exit 1
}
echo "$url 已经是 $version"
