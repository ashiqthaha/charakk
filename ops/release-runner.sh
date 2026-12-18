#!/usr/bin/env bash
set -euo pipefail
test "$(id -u)" = 0
test "$(hostname -s)" = uhschool-prod
readonly root=/opt/charakk lib=/usr/local/lib/charakk-release db=/var/lib/charakk/charakk.sqlite backup_dir=/var/backups/charakk
readonly node=${CHARAKK_NODE:-/usr/bin/node}
readonly build_user=charakk-build
exec 9>/run/lock/charakk-release.lock
flock -n 9 || { echo 'Another Charakk release check is running.'; exit 0; }
old=$(readlink -f -- "$root/current")
current=${old##*/}
[[ "$old" == "$root/releases/$current" && "$current" =~ ^[a-f0-9]{40}$ && -d "$old" ]]
test -x "$node"
health() {
  curl -fsS --max-time 3 http://127.0.0.1:8095/health \
    | "$node" -e 'const fs=require("fs");let v=JSON.parse(fs.readFileSync(0,"utf8"));if(v.ok!==true||v.paperOnly!==true)process.exit(1);'
}
systemctl is-active --quiet charakk.service
health
sha=$("$node" "$lib/release-select.mjs" "$current" /etc/charakk-release/approver.pem)
if [[ -z "$sha" ]]; then printf '%s\n' 'No new approved Charakk release.'; exit 0; fi
[[ "$sha" =~ ^[a-f0-9]{40}$ && "$sha" != "$current" ]]
readonly release="$root/releases/$sha"
[[ ! -e "$release" ]] || { echo 'Candidate already exists on disk; inspect before retrying.' >&2; exit 1; }
id "$build_user" >/dev/null
test -f "$db"
need_kib=$(( 524288 + 4 * ($(stat -c %s -- "$db") / 1024 + 1) ))
free_kib(){ df -Pk -- "$1" | awk 'NR==2 {print $4}'; }
for path in "$root" "$backup_dir" /var/tmp; do
  available=$(free_kib "$path")
  [[ "$available" =~ ^[0-9]+$ && "$available" -ge "$need_kib" ]] || { echo "Insufficient storage at $path." >&2; exit 1; }
done

stage=$(mktemp -d /var/tmp/charakk-build.XXXXXXXX)
installed=''
switched=0
cleanup(){
 local result=$?
 if (( switched )); then
  echo 'Activation failed. Restoring the prior Charakk symlink.' >&2
  rm -f -- "$root/.rollback.$$.link"
  if ln -s -- "$old" "$root/.rollback.$$.link" &&
     mv -Tf -- "$root/.rollback.$$.link" "$root/current" &&
     systemctl restart charakk.service; then
   for attempt in 1 2 3 4 5 6; do health && break; sleep 1; done
   health || echo 'Rollback path restored but Charakk health could not be verified.' >&2
  else
   echo 'Automatic rollback failed. Operator attention required.' >&2
  fi
 fi
 if [[ -n "$installed" && "$result" != 0 ]] && (( ! switched )); then
  echo "Release files left for inspection: $installed" >&2
 fi
 rm -rf -- "$stage"
 rm -f -- "$root/.next.$$.link"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
chmod 0711 "$stage"
install -d -m 0700 -o "$build_user" "$stage/work"
# Fetch, compile, test, and initialize a disposable database as a non-root user.
# The child sees no release signing key or GitHub secrets.
runuser -u "$build_user" -- env -i HOME="$stage/work" PATH="$(dirname "$node"):/usr/local/bin:/usr/bin:/bin" \
  /bin/bash -s -- "$stage/work" "$sha" "$current" "$node" <<'BUILD'
set -euo pipefail
work=$1 sha=$2 current=$3 node=$4
cd "$work"
git init -q source
cd source
git remote add origin https://github.com/ashiqthaha/charakk.git
git fetch -q --no-tags --depth=1 origin "$sha" "$current"
git checkout -q --detach "$sha"
test "$(git rev-parse HEAD)" = "$sha"
git diff --quiet "$current" "$sha" -- drizzle/ || { echo 'Migration files changed; manual review required.' >&2; exit 1; }
npm ci --no-audit --no-fund
npm run build
npm test
PORT=0 CHARAKK_DB="$work/candidate.sqlite" CHARAKK_SIGNUPS=closed "$node" vm/server.mjs >"$work/boot.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for i in 1 2 3 4 5 6 7 8; do grep -q 'listening on loopback port' "$work/boot.log" && break; sleep 1; done
grep -q 'listening on loopback port' "$work/boot.log"
BUILD
test "$(readlink -f "$stage/work/candidate.sqlite")" = "$stage/work/candidate.sqlite"
"$node" "$lib/release-db.mjs" compare "$db" "$stage/work/candidate.sqlite"
# This produces a fresh SQLite online snapshot including committed WAL contents.
# Verify it before changing the current pointer. Keep backups for manual retention.
backup_path="$backup_dir/charakk-$(date -u +%Y%m%dT%H%M%SZ)-${current:0:12}-$$.sqlite"
"$node" "$lib/release-db.mjs" backup "$db" "$backup_path"
test -s "$backup_path"
printf 'Verified snapshot: %s\n' "$backup_path"

src="$stage/work/source"
keep=(package.json vm/server.mjs vm/dist/kalari.mjs vm/dist/access.mjs vm/dist/native.mjs vm/dist/signin.js vm/dist/client.js vm/dist/style.css vm/dist/favicon.svg vm/dist/after-hours.jpg lib/academy.ts lib/lab.ts lib/market.ts lib/mission.ts lib/profile.ts)
for item in "${keep[@]}"; do
  test -f "$src/$item" && test "$(readlink -f "$src/$item")" = "$src/$item"
done
install -d -m 0755 "$release"
installed="$release"
for item in "${keep[@]}"; do install -D -m 0644 -- "$src/$item" "$release/$item"; done
ln -s -- "$release" "$root/.next.$$.link"
mv -Tf -- "$root/.next.$$.link" "$root/current"
switched=1
systemctl restart charakk.service
for attempt in 1 2 3 4 5 6 7 8; do health && break; sleep 1; done
health
pid=$(systemctl show -p MainPID --value charakk.service)
[[ "$pid" =~ ^[1-9][0-9]*$ && "$(readlink -f "/proc/$pid/cwd")" == "$release" ]]
switched=0
printf 'Activated verified Charakk release %s\n' "$sha"
