# Draft · owner sign-in inside Charakk

The existing account stays in SQLite. Two optional tables store an issuer/subject binding and passkey public keys with counters. No account is created. The private key stays on the authenticator. The app does not persist provider tokens, profile details or email. The selected provider must support HTTPS discovery, authorization code with PKCE S256, client_secret_post, RS256 signed ID tokens and a query response. Use the same stable HTTPS hostname throughout.

## Before changing admission

1. Keep the existing private edge policy active. Verify the hostname has no bypass, the origin is loopback-only, and the operator has a working recovery path. Confirm the owner can still open the existing account through the Access-only pilot. Independently compare the protected CHARAKK_ACCESS_OWNER userId and username with that SQLite users row. Preserve the original issuer, audience, subject and email pins. Stop on any mismatch. This path requires neither a Charakk password nor an enrollment code.
2. Register a confidential web client with the approved identity provider. Register exactly the public HTTPS origin plus `/auth/callback` as a redirect URI. Confirm the app can reach discovery, token and signing-key endpoints. Avoid logging request bodies, cookies, callback queries, provider tokens or secrets. Enable HTTPS, no caching and appropriate ingress limits on login and auth routes. Check callback traffic passes through the private gate in the same browser.
3. Save the previous release and its protected environment. Verify the current release, available space, SQLite online backup, integrity and rollback path. Rehearse with a disposable copy first. Review the two additive tables in vm/native.mjs as a manual schema change. The previous updater lacks both new bundles and its no-migration policy is insufficient for setup. Do not use the old updater, initial installer or an earlier pinned rollout.
4. Build the reviewed revision as an unprivileged user with Node 24, npm ci, npm run build and npm test. Assemble the 13 paths listed in this revision’s ops/release-runner.sh. Include vm/dist/native.mjs and vm/dist/signin.js. Test the assembled destination without node_modules before moving any live pointer.

## Private setup

5. Keep the existing CHARAKK_ACCESS_OWNER configuration and Access policy on every path. Schedule a supervised setup window with the owner. Set CHARAKK_NATIVE_AUTH=setup and CHARAKK_OWNER_ID to the verified existing UUID. Supply CHARAKK_OIDC_ISSUER, CHARAKK_OIDC_CLIENT_ID and CHARAKK_OIDC_CLIENT_SECRET in the protected service environment. Keep PUBLIC_ORIGIN at the exact HTTPS origin, CHARAKK_SIGNUPS=closed and CHARAKK_MARKET_ENABLED=false. Never put real values in Git or chat. Restart only Charakk. Check the revision, /health and denial without Access.
6. Have the owner start a fresh private browser session and authenticate at the existing gate. Setup checks the signed Access application JWT and local account on every request except health. Its issue time must be within 15 minutes. This limits token age and cannot establish when the upstream provider last challenged the user. Require a fresh upstream challenge for the supervised window. If the token expires or rotates, sign out at Access and restart that action.
7. At / choose **Confirm my practice account**, then **Create a passkey**. Verify the saved account and sign out of Charakk. Repeat confirmation and choose **Link single sign-on**, selecting the intended provider account. Verify the same saved account. Each confirmation permits one change in that browser with that exact assertion. Each step expires in five minutes. Test both methods independently and sign out. End setup promptly. If interrupted, roll back to Access-only.
8. With the edge gate still active, remove CHARAKK_ACCESS_OWNER from the app environment and change CHARAKK_NATIVE_AUTH to on together. Keep the protected original mapping available for recovery. Restart. Startup requires both bindings. Check both methods again in fresh sessions including a real iPhone. Test logout, blocked password POST, closed signup and enrollment, denied anonymous API and leaderboard requests, and unchanged practice data. Charakk logout leaves the provider and private edge sessions active.

## Remove the duplicate gate last

9. Only after separate operator authorization and successful checks, remove the interactive Access requirement for this exact hostname. Keep HTTPS, the tunnel, loopback binding and other hostnames unchanged. This exposes the sign-in screen to the internet. Immediately verify from an unauthenticated browser that / goes to the app login, both methods work independently, and private data stays inaccessible while signed out. Monitor errors and abuse. Native sessions last seven days. Unfinished ceremonies expire in memory and require one server process.

## Lost device or denied provider

If a provider temporarily denies access, use a linked passkey. For a lost device, treat existing sessions as exposed. Restore and verify the exact private edge gate first. If the device also held Access, invalidate its upstream access and sessions before proceeding. If the pinned owner cannot prove control through Access, keep the app private and recover that identity through the original administrator. Never repin by email or header.

Return to step 5 with one server process and the original protected mapping. In a fresh browser choose **Confirm my practice account**, then **Recover account**. Check the box for the affected method and revoke it. Revoking passkeys removes all of this owner's keys, including synced copies from Charakk's perspective. Revoking SSO removes the local issuer and subject link. Neither action deletes credentials from an external service. Each action ends all stored Charakk sessions for this owner and cancels pending ceremonies. Revoke upstream credentials separately if compromised.

Confirm again to link a replacement. For a new issuer revoke the old binding before switching provider settings. Repeat the tests in steps 7 and 8. If replacement fails, restore the Access-only pilot and retain the current database. Keep the gate in place.

## Rollback

Reinstate and verify the private edge gate first. Restore the prior release pointer and its original environment, removing the native variables. Restart only Charakk. Verify paper-only health, closed registration, the prior sign-in flow and saved account. Leave the additive tables and current database intact. Restoring a snapshot can lose newer activity and needs separate recovery review. Setup, native and legacy session digests are separate. The Access-only pilot ignores local sessions. Unexpired native sessions can resume on returning to native mode unless revoked. For a suspected compromise, revoke sessions and review stored bindings before re-enabling either mode.

## Isolated verification

After building, run `python tests/native-browser.py` with Playwright, cryptography, OpenSSL and Chromium. CHROMIUM may specify the executable. LEGACY_DIR may point to an assembled prior release for the beginning and rollback. The fixture uses loopback TLS, a synthetic provider and virtual authenticator. Browser certificate exceptions apply only in this disposable test. The Node client trusts only the added temporary test certificate alongside its normal roots.
