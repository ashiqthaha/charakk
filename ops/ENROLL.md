# Private practice enrollment

Use a reviewed release containing the enrollment handler. Keep the loopback service running with the exact HTTPS PUBLIC_ORIGIN, CHARAKK_SIGNUPS=closed and a private database directory. No restart or database migration is needed to issue or revoke a code.

1. Verify the private hostname allows only the intended owner, with no bypass or alternate public route. Confirm signed-out GET and POST to /enroll and /signup are blocked by Access, and ingress limits cover /enroll, /signup and /login. Disable request-body logging. The owner should authenticate through Access and see the enrollment form at /enroll. The form alone grants no access.
2. The owner runs the following from a private, unrecorded terminal on the host. Use a trusted, root-owned copy of ops/enroll.mjs from the same reviewed revision and the system Node 24 executable. The installer does not copy operator tools into the app. Replace the sample username before running. Never share the code through chat, URLs, screenshots or logs.

   ```sh
   sudo /usr/bin/node /usr/local/lib/charakk/enroll.mjs /var/lib/charakk/charakk.sqlite practice_owner
   ```

3. Enter that username, the displayed code and a new unique password in the private HTTPS /enroll form. Only the browser receives the password from the owner. The code expires after ten minutes. Its verifier binds the expiry and lowercase username to 32 random bytes. The service consumes it before inserting a new account. Existing passwords cannot be changed this way.
4. Sign out and sign back in through /login. Verify /health is paper-only and an unauthenticated origin GET /signup still redirects to /login. Public registration stays closed.

Only one verifier can exist. To cancel or clear an expired attempt, remove just the verifier before issuing another code. Wait for any pending submission to finish before reissuing. A failed insert after consumption needs a fresh code. If a response was lost, try login first.

```sh
sudo rm -f -- /var/lib/charakk/charakk.sqlite.enroll
```

Revoking a code does not remove an existing account or end a session. For application rollback, clear the verifier and restore the previous reviewed release with signup explicitly closed. Preserve the database and exclude the temporary verifier from backups.
