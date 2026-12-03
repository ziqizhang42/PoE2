#!/usr/bin/env bash
# Deploy to this production host.
#
#   scripts/deploy.sh          deploy the latest origin/main
#   scripts/deploy.sh <ref>    deploy an earlier commit or tag on main (rollback)
#
# The server runs only commits that are on GitHub's main branch. Make every
# change, engine upgrades included, on a development machine and push it;
# then run this here. See docs/deploy.md.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

die() { echo "deploy: $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

env_file=.env.prod
[ -f "$env_file" ] || die "$env_file is missing; create it from .env.prod.example (docs/deploy.md)"
grep -q '^APP_VERSION=' "$env_file" || die "$env_file has no APP_VERSION= line"
setting() { sed -n "s/^$1=//p" "$env_file" | tail -n 1; }

# Compose reads COMPOSE_FILE from .env.prod too, so hand-typed
# `docker compose --env-file .env.prod ...` commands see the same stack.
# Without it they would silently pick up compose.yaml, the development stack.
COMPOSE_FILE=$(setting COMPOSE_FILE)
[ -n "$COMPOSE_FILE" ] || die "set COMPOSE_FILE in $env_file (see .env.prod.example)"
export COMPOSE_FILE
compose() { docker compose --env-file "$env_file" "$@"; }
project=poe2-prod # the `name:` in compose.prod.yaml

# Swapping compose files changes who owns ports 80/443, which can take this
# site or its neighbours down. Do that only on purpose.
basenames() { tr "$1" '\n' | sed '/^$/d; s#.*/##' | sort | paste -sd, -; }
wanted=$(printf '%s' "$COMPOSE_FILE" | basenames :)
running=$(docker ps -a --filter "label=com.docker.compose.project=$project" \
  --format '{{.Label "com.docker.compose.project.config_files"}}' | sed -n 1p | basenames ,)
if [ -n "$running" ] && [ "$running" != "$wanted" ] && [ "${ALLOW_COMPOSE_CHANGE:-}" != 1 ]; then
  die "the running stack uses $running, but .env.prod selects $wanted.
Fix COMPOSE_FILE in .env.prod, or rerun with ALLOW_COMPOSE_CHANGE=1 if the switch is intended."
fi

step "Checking the checkout"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git status --short --untracked-files=no
  die "tracked files were edited on this server. Make the change on your development machine, push, and deploy that; or discard these edits with: git checkout -- ."
fi
git fetch --quiet --tags origin
if ! git merge-base --is-ancestor HEAD origin/main; then
  git log --oneline origin/main..HEAD
  die "this checkout has commits that are not on origin/main (above). Push them from a development machine, or move them aside with: git branch saved-\$(date +%F) && git reset --keep origin/main"
fi
ref=${1:-origin/main}
target=$(git rev-parse --verify --quiet "$ref^{commit}") || die "unknown commit or tag: $ref"
git merge-base --is-ancestor "$target" origin/main || die "$ref is not on origin/main"

version=$(git rev-parse --short "$target")
previous=$(setting APP_VERSION)
export APP_VERSION=$version # for every compose command below; saved to .env.prod at the switch
if [ "$version" = "$previous" ] && [ "$(git rev-parse HEAD)" = "$target" ]; then
  echo "Already running $version."
  exit 0
fi
echo "Running: ${previous:-nothing}   Deploying: $version  $(git log -1 --format=%s "$target")"
trap 'echo "
deploy: stopped before finishing. The site keeps running ${previous:-its current version} unless the start step began.
Logs:      docker compose --env-file $env_file logs --tail=100 migrate backend caddy
Roll back: scripts/deploy.sh ${previous:-<previous version>}" >&2' ERR

git reset --quiet --keep "$target"
compose config --quiet

step "Building $version (the current site stays up)"
if docker image inspect "poe2-backend:$version" "poe2-migrate:$version" "poe2-web:$version" >/dev/null 2>&1; then
  echo "Images for $version already exist; reusing them."
else
  compose build --pull
fi

# The db image tag pins only the major version (postgres:18). Minor releases are
# drop-in bug and security fixes, so every deploy takes the newest one; a major
# upgrade needs a planned pg_upgrade or dump and restore, and only happens by
# editing compose.prod.yaml. A changed image restarts the database at the
# switch, after the backup below.
step "Checking for a PostgreSQL update"
db_image=$(compose config --images db 2>/dev/null) || db_image=""
if [ -z "$db_image" ]; then
  echo "WARNING: could not tell which image the db service uses; skipping." >&2
elif compose pull --quiet db; then
  db_container=$(compose ps --quiet db)
  db_running=""
  [ -z "$db_container" ] || db_running=$(docker inspect --format '{{.Image}}' "$db_container")
  db_latest=$(docker image inspect --format '{{.Id}}' "$db_image")
  if [ -n "$db_running" ] && [ "$db_running" != "$db_latest" ]; then
    echo "A newer $db_image is available; the database restarts during the switch."
  else
    echo "$db_image is current."
  fi
else
  echo "WARNING: could not pull $db_image; keeping the current one." >&2
fi

step "Backing up the database"
backup_dir=$(setting BACKUP_DIR)
backup_dir=${backup_dir:-$HOME/poe2-backups}
if [ -n "$(compose ps --status running --quiet db)" ]; then
  mkdir -p "$backup_dir" && chmod 700 "$backup_dir"
  backup="$backup_dir/poe2-$(date -u +%Y%m%dT%H%M%SZ)-before-$version.dump"
  compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$backup"
  test -s "$backup"
  compose exec -T db pg_restore --list < "$backup" > /dev/null
  echo "$backup ($(du -h "$backup" | cut -f1))"
else
  echo "The database is not running yet; nothing to back up."
fi

step "Starting $version"
sed -i "s/^APP_VERSION=.*/APP_VERSION=$version/" "$env_file"
grep -q "^APP_VERSION=$version\$" "$env_file" || die "could not set APP_VERSION in $env_file"
compose up -d --wait --remove-orphans
trap - ERR

step "Checking the public site"
domain=$(setting DOMAIN)
if curl --fail --silent --show-error --max-time 15 "https://$domain/ready" > /dev/null; then
  echo "https://$domain/ready OK"
else
  echo "WARNING: the containers are healthy, but https://$domain/ready failed from this host. Check the front proxy and DNS." >&2
fi

echo "
Deployed $version (was ${previous:-nothing}).
Roll back: scripts/deploy.sh ${previous:-<previous version>}"
