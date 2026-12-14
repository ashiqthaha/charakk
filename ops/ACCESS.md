# Single sign-in for an existing private account

This optional mode lets the owner open the application root immediately after Cloudflare Access authentication. No enrollment, password change or database migration is involved. Keep the entire hostname behind an owner-only Access policy and the origin on loopback. Keep HTTPS PUBLIC_ORIGIN and CHARAKK_SIGNUPS=closed. Only /health is exempt from origin verification.

In the trusted service environment set CHARAKK_ACCESS_OWNER to a single JSON object. In a systemd EnvironmentFile quote the entire JSON value with single quotes. Keep this file private and outside Git. Obtain each value independently from trusted operator records.

| Field | Required value |
| --- | --- |
| issuer | Exact HTTPS team origin ending in .cloudflareaccess.com without a trailing slash |
| audience | Application AUD tag, 64 lowercase hex characters |
| email | Exact owner email as issued by Access |
| subject | Owner's Access user ID (sub) |
| username | Existing normalized local username |
| userId | Existing SQLite users.id UUID for that same username |

Never infer the account from an incoming header or populate the pins from an unverified token. Invalid configuration stops startup. Missing or mismatched accounts deny access. While enabled, local sessions are ignored and login POST, signup and enrollment are blocked.

On each request the origin verifies the [application JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) with RS256. The issuer's certs endpoint must be reachable over HTTPS. Keys are cached for up to 60 seconds. An unknown key can trigger refresh after a five-second cooldown. Failed verification denies access, including when a required refresh fails. Existing cached keys remain usable until refresh or expiry.

Check that opening / shows the existing practice state and that sign-out reaches [Access logout](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/). The origin clears its browser cookie and redirects to /cdn-cgi/access/logout. Access controls revocation. The origin cannot instantly revoke a previously copied signed token. Verify actual browser sign-out and identity provider behavior before relying on it.

To return to password login, remove the setting and restart only the app with signup still closed. Existing unexpired local sessions may work again. Keep the Access gate in place.
