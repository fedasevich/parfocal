# 0452. Sign-out and the sign-in step before a signature stay in the app

- Date: 2026-12-18
- Status: Accepted
- Deciders: agent, under the owner's request of 2026-12-18
- Backlog: PILOT-091 (signing out and signing off stay inside the app and stop failing with 500). Amends [ADR 0410](0410-a-signature-needs-a-sign-in-from-the-last-5-minutes.md) (a signature needs a sign-in from the last 5 minutes) and [ADR 0025](0025-zitadel-bff-login.md) (Zitadel login through the BFF).

## Context

The owner signed off a task on app.parfocal.eu on 2026-12-18. The API refused with `fresh-sign-in-needed`, the web sent him to Zitadel's hosted login with `prompt=login`, and he came back to four 500 errors before the fifth try signed. Sign-out also passed through Zitadel's `end_session` page. Since IAM-027 (the app's own sign-in screens) and IAM-032 (passkeys on the app origin), password and passkey sign-in run through Zitadel's session API on the app's own pages, so these trips to Zitadel prove nothing the app cannot check itself. The lock screen had a password field whose value was thrown away before it sent people to the hosted login too.

The 500s were not auth errors. Neon's 0.25 compute unit ran out of memory with about 100 server connections: up to 3 web containers, each with a pool of 40, behind the PgBouncer pooler.

## Options

1. Keep the hosted login for the sign-in step and sign-out. Nothing to build, and the owner keeps leaving the app.
2. Run the sign-in step through the app's password sign-in (`POST /api/auth/sign-in`), which opens a new BFF session. Gemini 4 Carbon pointed out that this can swap the signed-in account mid-signature, resets the active workspace and the 12 hour lifetime, and drops `mfa` from the factors, which locks a two-factor workspace.
3. A signed-in endpoint, `POST /api/auth/fresh-sign-in`, checks the password of the session's own Zitadel user with the session API, ends that Zitadel session at once, and writes the current time as the session's `auth_time`. The session, its workspace, factors and lifetime stay.

## Decision

Option 3, with these rules.

- The endpoint works only for sessions opened through the app's own sign-in, which the sealed tokens now mark. A session opened through the hosted login (SAML single sign-on, second factor set-up) answers 409 `sign-in-with-organisation`, and the web then uses the `reauth` login of ADR 0410 as before, since the app cannot check an organisation's password.
- The signing window asks "Confirm it is you" with a password field in place, and the annotate slide sign-off opens the same small window. A wrong password signs nothing. "Sign in with your organisation instead" keeps the hosted route for single sign-on accounts.
- The app's sign-in ends the Zitadel session it made right after the code exchange. Sign-out of such a session revokes the refresh token and goes straight to `/sign-in` with no `end_session` visit, because the browser never holds a Zitadel cookie. Sessions from the hosted login still visit `end_session`, which ends Zitadel's own cookie on shared machines.
- The lock screen checks the typed password with the app's password sign-in for the locked person's own email, and a wrong one keeps the screen locked. It goes to the hosted login only when the API has no login client.
- Session refresh stays server-side with refresh tokens, unchanged.
- An API container takes 8 requests at once with a pool of 16, at most 2 web containers run, so the web function opens at most 32 database connections. A database out of memory, out of connections or a full pool answers 503 `database-busy` with `Retry-After: 2` instead of 500, queries already retry on it, and a write retries twice.

## Consequences

- Sessions opened before this release carry no mark, so their first signature still goes to the hosted login once. Signing in again ends that.
- The sign-in step has no passkey option, because a passkey check through the session API would need its own challenge endpoint. TODO: add one if people without a password ask.
- Unlocking with a password opens a new session, as the hosted unlock did, so a two-factor workspace still asks for the second factor after an unlock.
- The 32 connection budget is a guess below the roughly 100 that failed. TODO: the owner may raise the Neon compute instead, see `docs/decisions.md`.
