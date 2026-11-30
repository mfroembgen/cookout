# People hold no Identity token, and admins get back in by a boot login link

2026-11-28 (mattpocock/cookout#917, spec mattpocock/cookout#900 "Moving over (D6)"). Matt's decision is spec #900's D6, "One release moves everyone over" (Q6, board thread 7142, msg 7280, accepted in msg 7282, 2026-11-27): people's Identity tokens stop working, and the deploy prints a one-time login link for each admin. The refusal codes `token_login_gone` and `log_out_everywhere_instead` are proposed in the ticket, awaiting Matt. Supersedes [ADR 0032](0032-the-admin-token-is-a-required-setting.md), [ADR 0039](0039-cookout-admin-name-names-the-admin-token-identity.md) and [ADR 0130](0130-boot-applies-the-admin-token-only-when-the-setting-changes.md), and the token login of [ADR 0103](0103-a-web-login-issues-its-own-login-credential.md). Amends [ADR 0162](0162-the-first-admin-comes-from-a-setup-link-and-the-admin-token-is-optional.md), whose admin token rules no longer apply.

## Context

A person's Identity token was a long-lived secret with no name, no expiry and no last-used time, which a person pasted into the web UI's login page or `cookout login --token` and which an admin token setting could put back at every boot. Spec #900 replaced each of its uses first: sessions and their lineage (ADR 0153), browser approval, Login alerts, agent keys with each agent's token kept as its key named `legacy` (ADR 0157), login links, the setup link and `cookout admin` on the server console (ADR 0162), admin oversight (ADR 0161), and the test servers logging people in by session. With every way in replaced, the token can go without leaving anyone unable to log in.

## Decision

- **One storage migration, on every Layer** (memory, SQLite, Postgres), deletes every person's Identity token. A session made with one is not ended: it becomes a root in the lineage and keeps working, so every browser and CLI already logged in stays logged in. Agents' tokens are already agent keys and stay.
- **A person's old token is refused everywhere**, `POST /v1/session` included, with 401 `token_unknown`, whose message says a person logs in with Approve from another device or `cookout login`, and that a script runs as an agent with an agent key (`cookout agent-key create <agent> <key-name>`). The login page's token card is gone: it shows Approve from another device and the login-link line. `cookout login --token` exits 1 with `token_login_gone`, saying to run `cookout login`.
- **No rotation.** `POST /v1/identities/:name/token` is always refused: for a person with 409 `log_out_everywhere_instead`, pointing at Log out everywhere (`cookout logout --everywhere`), for an agent with 409 `agent_keys_instead` (ADR 0157). `cookout identity rotate` is removed; the SDK keeps `rotateToken`, typed `Promise<never>`.
- **Creating a person answers a login link, not a token**: `{ identity, loginLink }` (`IdentityWithLoginLinkResponse` in the SDK, replacing `IdentityWithTokenResponse`). Reactivating anyone answers `{ identity }` with no token: a person logs in again, and an agent's owner makes it an agent key.
- **The admin token setting is retired.** `COOKOUT_ADMIN_TOKEN` and `COOKOUT_ADMIN_NAME` are ignored: when either is set, `cookout serve` prints one warning line on stderr and starts. The migration drops the `admin_setting` record ADR 0130 kept.
- **Admins get back in by a boot login link.** The migration records every active admin as awaiting a login link. The first boot after it prints on stdout one JSON line `{ "admin", "expiresAt", "loginLink" }` per such admin: a one-time login link, good for 15 minutes, which is a root in the lineage. A later boot prints none. If the line is lost or the link expires, `cookout admin login-link <name>`, run where `cookout serve` runs on the same database settings (ADR 0162), prints a fresh one.

## Considered options

- **Keep the token for people as one more credential, listed beside their sessions**: rejected (D6). It would keep a secret with no name and no expiry that sits in shell profiles and is pasted into pages, which is what spec #900 set out to remove.
- **End the sessions made with a person's token when it is deleted**: rejected. It would log everyone out at the deploy; the sessions are their own credentials, so they become roots instead.
- **Keep `COOKOUT_ADMIN_TOKEN` as a way in for scripts**: rejected. A script runs as an agent with an agent key, and the server console (`cookout admin login-link`) is the way in for a person.

## Consequences

- After the deploy, each admin logs in from the boot's line in the logs, or on Fly with `fly ssh console -a cookout -C "cookout admin login-link <name>"`. Everyone else's sessions keep working; a person with none logs in by Approve from another device or a login link an admin sends.
- A deployment that still sets `COOKOUT_ADMIN_TOKEN` or `COOKOUT_ADMIN_NAME` starts as before, with the warning, and the values do nothing; unset them. CI's `COOKOUT_E2E_ADMIN_TOKEN` holds the `ci` admin's web session, made from a login link, which renews on use and ends after 90 days unused (ADR 0145).
- A person's `COOKOUT_TOKEN` in a script stops working at the deploy: the script moves to an agent and one of its agent keys.
