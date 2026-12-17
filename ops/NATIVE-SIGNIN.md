# Draft · owner sign-in inside Charakk

The existing account stays in SQLite. Two optional tables store an issuer/subject binding and passkey public keys with counters. No account is created. The private key stays on the authenticator. The app does not persist provider tokens, profile details or email. The selected provider must support HTTPS discovery, authorization code with PKCE S256, client_secret_post, RS256 signed ID tokens and a query response. Use the same stable HTTPS hostname throughout.

## Before changing admission

1. Keep the existing private edge policy active. Verify the hostname has no bypass, the origin is loopback-only, and the operator has a working recovery path. Confirm the owner knows their original Charakk password. If it is unavailable, stop. There is no email recovery or automatic account linking.
2. Register a confidential web client with the approved identity provider. Register exactly the public HTTPS origin plus `/auth/callback` as a redirect URI. Confirm the app can reach discovery, token and signing-key endpoints. Avoid logging request bodies, cookies, callback queries, provider tokens or secrets. Enable HTTPS, no caching and appropriate ingress limits on login and auth routes. Check callback traffic passes through the private gate in the same browser.
3. Save the previous release and its protected environment. Verify the current release, available space, SQLite online backup, integrity and rollback path. Rehearse with a disposable copy first. Review the two additive tables in vm/native.mjs as a manual schema change. The previous updater lacks both new bundles and its no-migration policy is insufficient for setup. Do not use the old updater, initial installer or an earlier pinned rollout.
4. Build the reviewed revision as an unprivileged user with Node 24, npm ci, npm run build and npm test. Assemble the 13 paths listed in this revision’s ops/release-runner.sh. Include vm/dist/native.mjs and vm/dist/signin.js. Test the assembled destination without node_modules before moving any live pointer.

## Private setup

5. Keep the Cloudflare Access policy protecting all paths. In the app service only, remove CHARAKK_ACCESS_OWNER and set CHARAKK_NATIVE_AUTH=setup. Set CHARAKK_OWNER_ID from the independently verified existing local users.id. Set CHARAKK_OIDC_ISSUER, CHARAKK_OIDC_CLIENT_ID and CHARAKK_OIDC_CLIENT_SECRET through the protected service environment. Keep PUBLIC_ORIGIN at the exact HTTPS origin, CHARAKK_SIGNUPS=closed and CHARAKK_MARKET_ENABLED=false. Never put real values in Git or chat. Restart the staged app under the private gate. Check the running revision and /health.
6. Open / in the owner’s browser. Choose Set up sign-in, confirm the existing username and password, then create a passkey. Verify the saved account and sign out. Repeat proof and choose Link single sign-on, selecting the intended provider account. Verify the same saved account. Each proof authorizes one ceremony. Complete each step within five minutes. Sign out and test each method independently. Keep setup private. An existing SSO link cannot be overwritten. There is no self-service revocation UI.
7. Change only CHARAKK_NATIVE_AUTH to on. Restart. Startup requires both bindings. Check both methods again in fresh sessions including a real iPhone. Test logout, blocked password POST, closed signup and enrollment, denied anonymous API and leaderboard requests, and unchanged practice data. The in-app logout ends the Charakk session. The provider may keep its own session.

## Remove the duplicate gate last

8. Only after separate operator authorization and successful checks, remove the interactive Access requirement for this exact hostname. Keep HTTPS, the tunnel, loopback binding and other hostnames unchanged. This exposes the sign-in screen to the internet. Immediately verify from an unauthenticated browser that / goes to the app login, both methods work independently, and private data stays inaccessible while signed out. Monitor errors and abuse. Native sessions last seven days. Unfinished ceremonies expire in memory and require one server process.

## Rollback

Reinstate and verify the private edge gate first. Restore the prior release pointer and its original environment, removing the native variables. Restart only Charakk. Verify paper-only health, closed registration, the prior sign-in flow and saved account. Leave the additive tables and current database intact. Restoring a snapshot can lose newer activity and needs separate recovery review. Native and legacy tokens use separate cookie names and digests. Previously unexpired legacy sessions can resume. For a suspected compromise, revoke sessions and review stored bindings before re-enabling either mode.

## Isolated verification

After building, run `python tests/native-browser.py` with Playwright, cryptography, OpenSSL and Chromium. CHROMIUM may specify the executable. LEGACY_DIR may point to an assembled prior release for the beginning and rollback. The fixture uses loopback TLS, a synthetic provider and virtual authenticator. Browser certificate exceptions apply only in this disposable test. The Node client trusts only the added temporary test certificate alongside its normal roots.
