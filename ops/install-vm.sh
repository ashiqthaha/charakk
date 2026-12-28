#!/usr/bin/env bash
set -euo pipefail
target_sha=${1:-}
[[ $target_sha =~ ^[0-9a-f]{40}$ ]] || { echo 'Pass the approved full release commit SHA.' >&2; exit 1; }
test "$(hostname -s)" = uhschool-prod || { echo 'Wrong host; nothing changed.' >&2; exit 1; }
test "$(id -u)" != 0 || { echo 'Run as the normal SSH user, not root.' >&2; exit 1; }
sudo -n true
cd "$(git rev-parse --show-toplevel)"
test "$(git rev-parse HEAD)" = "$target_sha" || { echo 'Checkout does not match the release.' >&2; exit 1; }
test -z "$(git status --porcelain --untracked-files=normal)" || { echo 'Use a clean checkout.' >&2; exit 1; }
node_path=$(readlink -f "$(command -v node)")
case "$node_path" in /usr/*|/opt/*) ;; *) echo 'The systemd service needs Node 24+ in /usr or /opt, not a home folder.' >&2; exit 1;; esac
"$node_path" -e 'if (+process.versions.node.split(".")[0] < 24) process.exit(1)'
test ! -e /etc/systemd/system/charakk.service
test ! -e /opt/charakk
test -z "$(ss -H -ltn 'sport = :8095')" || { echo 'Port 8095 is already in use.' >&2; exit 1; }
test "$(df -Pm /opt | awk 'NR==2 {print $4}')" -ge 500 || { echo 'Not enough disk space for the staged build.' >&2; exit 1; }

# Build and test as the SSH user before installing service files.
npm ci --no-audit --no-fund
npm run build
npm test
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/charakk.service" <<UNIT
[Unit]
Description=Charakk paper trading lab
After=network.target
[Service]
Type=simple
DynamicUser=yes
StateDirectory=charakk
WorkingDirectory=/opt/charakk/current
Environment=PORT=8095
Environment=PUBLIC_ORIGIN=https://charakk.ashiqthaha.com
Environment=CHARAKK_DB=/var/lib/charakk/charakk.sqlite
Environment=CHARAKK_SIGNUPS=closed
EnvironmentFile=-/etc/charakk/charakk.env
ExecStart=$node_path /opt/charakk/current/vm/server.mjs
Restart=on-failure
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
UMask=0077
[Install]
WantedBy=multi-user.target
UNIT
release="/opt/charakk/releases/$target_sha"
sudo -n install -d -m 0755 "/opt/charakk/releases" "$release" "$release/vm" "$release/vm/dist" "$release/lib"
sudo -n install -m 0644 package.json "$release/package.json"
sudo -n install -m 0644 vm/server.mjs "$release/vm/server.mjs"
sudo -n install -m 0644 vm/dist/{client.js,style.css,favicon.svg,after-hours.jpg,access.mjs,kalari.mjs,native.mjs,signin.js} "$release/vm/dist/"
sudo -n install -m 0644 lib/{academy.ts,lab.ts,market.ts,mission.ts,profile.ts} "$release/lib/"
sudo -n ln -s "$release" /opt/charakk/current
sudo -n install -m 0644 "$tmp/charakk.service" /etc/systemd/system/charakk.service
sudo -n systemctl daemon-reload
sudo -n systemctl start charakk.service
curl --fail --silent --show-error --retry-connrefused --retry 5 --retry-delay 1 --max-time 3 http://127.0.0.1:8095/health
printf '\nStaged at loopback only, signups closed. Add the approved Cloudflare route and verify HTTPS before enabling startup/signups.\n'
