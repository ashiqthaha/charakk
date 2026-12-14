# Charakk approved releases on uhschool-prod
This is prepared for the existing Oracle VM. It is not active until an operator installs the units and verifies the timer. No DNS or other unit is changed. The timer polls public GitHub every five minutes; no GitHub write token or cloud subscription is needed.

## Approval and preflight
- Install and verify the first Charakk release separately using the existing Cloudflare/VM guide. This updater refuses an absent or unhealthy running installation.
- Generate an Ed25519 signing key on an operator-controlled machine, not on the VM or in GitHub. Store the public key only at `/etc/charakk-release/approver.pem`. Configure `CHARAKK_NODE` in optional `runtime.env` if Node 24+ is not `/usr/bin/node`. The updater trusts the installed key, the public release author `ashiqthaha`, and tags of form `charakk-vMAJOR.MINOR.PATCH`.
- A normal push never deploys. An approved stable GitHub release has an exact tag pointing to main and a JSON-only release body like `{"version":1,"commit":"FULL_SHA","migrations":"none","signature":"BASE64_SIGNATURE"}`. Sign the exact UTF-8 approval message with Ed25519 (not a hash/signature from GitHub's UI). The message has four lines and a final newline: `charakk-release-v1`, the tag, the full SHA, and `no-migrations`. For example, on a secure workstation using OpenSSL:
  ```sh
  printf 'charakk-release-v1\n%s\n%s\nno-migrations\n' "$TAG" "$SHA" > approval.txt
  openssl pkeyutl -sign -inkey "$PRIVATE_KEY" -rawin -in approval.txt | openssl base64 -A
  ```
  Sign only after reviewing the change and verifying the required build/test action for that exact SHA. Protect the signing key and never paste it into chat, GitHub or the VM.
- The watcher independently rejects unsigned, draft, prerelease, off-main, older/divergent, or non-green commits. It checks the specific build/test workflow triggered by a push to main for the exact commit, not another branch or a commit-status badge.
- Activation checks free disk space, builds/tests in an unprivileged staging directory, rejects changed migration files or different SQLite schemas, and makes a fresh online backup. The backup must pass SQLite quick-check and schema comparison before the live link moves. Keep backups and monitor capacity; no automatic deletion. Any migration, including a data-only migration, requires a separately reviewed manual deployment. A symlink switch followed by an unhealthy process triggers rollback.
- Keep the deciding workflow and GitHub account protected. Remote build/install scripts run only as the dedicated build user. The Node/npm/Git/curl/systemd tools must already be installed; do not buy anything.

## Install only on the verified host
Run from a reviewed commit containing the release tools. Before the following, confirm `hostname -s` is `uhschool-prod` and `charakk.service` is active and healthy on loopback. Set the public verify key as described above; do not enable the timer with no key.

```sh
sudo install -d -m 0755 /usr/local/lib/charakk-release
sudo install -d -m 0700 /etc/charakk-release /var/backups/charakk
getent passwd charakk-build >/dev/null || sudo useradd --system --no-create-home --shell /usr/sbin/nologin charakk-build
sudo install -m 0644 ops/release-{policy,select,db}.mjs /usr/local/lib/charakk-release/
sudo install -m 0755 ops/release-runner.sh /usr/local/lib/charakk-release/
sudo install -m 0644 ops/charakk-release.{service,timer} /etc/systemd/system/
sudo test -s /etc/charakk-release/approver.pem
sudo systemctl daemon-reload
sudo systemctl start charakk-release.service
sudo journalctl -u charakk-release.service -n 25 --no-pager
sudo systemctl enable --now charakk-release.timer
sudo systemctl list-timers charakk-release.timer
```

For the initial no-op smoke test, leave GitHub without a new approved release and look for the exact `No new approved Charakk release.` line. Verify loopback health and the public HTTPS route separately before marking complete. Log failures in the journal without retrying stale activations automatically outside the timer. Pause with `sudo systemctl disable --now charakk-release.timer`; this does not stop Charakk. Removing an approval is done in GitHub, not by rolling back or deleting live data.
