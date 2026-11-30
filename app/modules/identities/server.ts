/**
 * Identities on the backend: bearer auth, issuing tokens, `GET /v1/whoami`
 * and the web UI's session cookie. A token is never stored: only its hash, made by `Secrets`, goes into `Storage`.
 */
import {
  AgentSessionSent,
  Caller,
  CredentialSent,
  HarnessSent,
  LoginCredentialSent,
  WebhookCommandThread,
  authenticate,
  credentialsOf,
  harnessOf,
  issueToken,
  requireWebhookCommandRoute,
} from "./lib/server/auth.ts";
import { Context, Effect, Layer, Option } from "effect";
import type { Credentials, IdentityChanges, IssuedToken, Principal } from "./lib/server/auth.ts";
import type { Gate, Route } from "../http/server.ts";
import {
  agentKeyRoutes,
  identityAdminRoutes,
  loginLinkRoutes,
  loginRoutes,
  openLinkRoutes,
  openLoginRoutes,
  responseSchemas,
  sessionRoutes,
} from "./lib/server/routes.ts";
import { HttpServerRequest } from "effect/http";
import type { Refusal } from "../http/index.ts";
import { Secrets } from "../secrets/server.ts";
import { Storage } from "../storage/server.ts";
import type { StorageUnavailable } from "../storage/server.ts";
import { callerRoutes } from "./lib/server/session.ts";

export { Caller };
/**
 * The hash of the agent session token the request was sent with, and none for any other token: `leave` revokes it,
 * and an open stream checks it is still live.
 */
export { AgentSessionSent } from "./lib/server/auth.ts";

/** The hash of the Login credential the request was sent with, if it was: a web session's cookie holds one (ADR 0103). */
export { LoginCredentialSent } from "./lib/server/auth.ts";
/**
 * The hash of the credential the request was sent with, whatever its kind (Identity token, session, agent session):
 * what the request makes (a session, an agent session, a join code, an approval) records it as its parent (ADR 0153).
 */
export { CredentialSent } from "./lib/server/auth.ts";
/**
 * Ends with `login_expired` once the request's Login credential has gone 90 days unused, for an open stream to end
 * with; never for any other token.
 */
export { sentLoginCredentialEnded } from "./lib/server/login-ends.ts";
/**
 * The one thread a request may reply in when it carries a command token, and none for any other token. `Messages`
 * posts such a request only as a reply in this thread.
 */
export { WebhookCommandThread } from "./lib/server/auth.ts";
/**
 * The harness the request named in `cookout-harness`, as a field to spread into a message to post: only an
 * agent identity's request carries one (a human's is refused with 403 `agent_as_human`), and none without the header.
 */
export { sentHarness } from "./lib/server/auth.ts";

export type IdentitiesService = {
  /**
   * The identity behind a request's `Authorization` header or, without one, its session cookie, and for a command
   * token the thread of its call. An agent session token's use moves its expiry on. Refuses with 401 `token_missing`,
   * `token_unknown`, `token_revoked`, `token_expired`, `login_expired`, `agent_session_revoked` or
   * `agent_session_expired`. A Login credential's use moves its expiry on to 90 days later.
   */
  readonly authenticate: (credentials: Credentials) => Effect.Effect<Principal, Refusal | StorageUnavailable>;
  /** A new token and its hash. Creating an identity and rotating a token both issue one. */
  readonly issueToken: Effect.Effect<IssuedToken>;
};

export class Identities extends Context.Service<Identities, IdentitiesService>()(
  "@ai-hero/cookout/identities/server/Identities",
) {}

/** `Identities` on the running `Storage` and `Secrets`. */
export const identitiesLayer: Layer.Layer<Identities, never, Storage | Secrets> = Layer.effect(
  Identities,
  Effect.gen(function* () {
    const storage = yield* Storage;
    const secrets = yield* Secrets;
    return {
      authenticate: authenticate(storage, secrets),
      issueToken: Effect.provideService(issueToken, Secrets, secrets),
    };
  }),
);

/**
 * The gate every route but `/v1/health` sits behind: authenticates the request's bearer token or, without one, its
 * session cookie, and provides its identity as `Caller`. Refuses with 401 `token_missing`, `token_unknown`, `token_revoked`, `token_expired` or `login_expired`. A command token gets 403
 * `outside_command_thread` on every route but `POST /v1/messages`, and its thread as `CommandThread`. A human's
 * token sent with `cookout-harness` gets 403 `agent_as_human` on every route but join (`POST /v1/agent-session`);
 * an agent's provides the tool as `HarnessSent`.
 */
export const requireToken: Gate<
  Caller,
  Identities | HttpServerRequest.HttpServerRequest,
  Refusal | StorageUnavailable
> = (effect) =>
  Effect.gen(function* () {
    const identities = yield* Identities;
    const request = yield* HttpServerRequest.HttpServerRequest;
    const { agentSession, credential, identity, loginCredential, webhookCommandThread } =
      yield* identities.authenticate(credentialsOf(request));
    const harness = yield* harnessOf({ headers: request.headers, identity, target: request });
    if (Option.isSome(webhookCommandThread)) {
      yield* requireWebhookCommandRoute(request);
    }
    return yield* effect.pipe(
      Effect.provideService(Caller, identity),
      Effect.provideService(WebhookCommandThread, webhookCommandThread),
      Effect.provideService(HarnessSent, harness),
      Effect.provideService(AgentSessionSent, agentSession),
      Effect.provideService(LoginCredentialSent, loginCredential),
      Effect.provideService(CredentialSent, Option.fromUndefinedOr(credential)),
    );
  });

/**
 * The identity routes: whoami, web login and logout, create, list, the refused token rotation, admins, a person's sessions (ADR 0153)
 * and an agent's keys (ADR 0157). They need `Caller`, which `requireToken` provides.
 */
export const identityRoutes: readonly Route<Caller | Storage | Secrets | IdentityChanges>[] = [
  ...callerRoutes,
  ...identityAdminRoutes,
  ...loginRoutes,
  ...loginLinkRoutes,
  ...sessionRoutes,
  ...agentKeyRoutes,
];

/**
 * The routes that need no token: starting a login request and collecting it (ADR 0047), and redeeming a login link
 * (#912) or the setup link (#913). The server puts its per-address request limit in front of them.
 */
export const openIdentityRoutes: typeof openLoginRoutes = [...openLoginRoutes, ...openLinkRoutes];

export { oidcRoutes } from "./lib/server/oidc-routes.ts";
export { type OidcSettings, oidcSettingsFor, withOidcSignIn } from "./lib/server/oidc-settings.ts";

/**
 * The request limit of the client address a request to one of the no-token routes comes from (`Limits` provides it),
 * and the step that takes one request from it; a fresh setup link while the store has no admin, and a login link made
 * from the server console (#913, ADR 0162); and a login link made with no admin act to alert on, for `pnpm dev` to print
 * for its admin (#995), who `adminWithoutToken(name)` makes with no Identity token (#999).
 */
export { AddressLimit, adminWithoutToken, consoleLoginLink, loginLinkFor, setupLinkFor } from "./lib/server/routes.ts";

/**
 * The client IP and User-Agent (its first 500 characters) a Login or agent join request starts from, to store with
 * it (#905), from the request's client address and headers.
 */
export { requestOriginOf } from "./lib/server/login-support.ts";

/** The wire fields of what a person sees about a Login or agent join request before Approve (#905). */
export { approvalRequestDetailsFields } from "./lib/server/login-wire.ts";

/** Feeder routes (owner or admin), the check for a Feeder, and its refusal when it would watch, read or join (ADR 0160). */
export { feederRefused, feederRoutes, isFeeder, refuseFeeder } from "./lib/server/feeders.ts";
/** `PUT /v1/identities/:name/owner`, an admin transferring an agent to another human. It needs `Caller`. */
export { transferRoutes } from "./lib/server/transfer.ts";

/**
 * `POST /v1/identities/:name/deactivate` and `/reactivate`: an admin, or the human who owns an agent, switches an
 * identity off or back on (ADR 0045). Only an identity no message names can be deleted, by an admin.
 */
export { deactivationRoutes } from "./lib/server/deactivation.ts";

/**
 * `DELETE /v1/identities/:name` (admin) and `GET /v1/identities/:name/message-count`: deleting an identity no message
 * names, with everything that refers to it. It needs `Caller`. A deletion is published on the `IdentityChanges` hub.
 */
export { deletionRoutes } from "./lib/server/deletion.ts";

/** The response Schemas of the identity routes, for the SDK's generated validators. */
export const identityResponseSchemas = { ...responseSchemas };

/** The response Schemas of the login routes, for the SDK's generated validators. */
export { loginResponseSchemas } from "./lib/server/routes.ts";

/** Refuses with 403 `admin_only` unless `Caller` is an admin. */
export { requireAdmin } from "./lib/server/auth.ts";

/**
 * Refuses with 403 `not_owner` unless `Caller` is an admin or the human who owns the named agent (Matt, 2026-11-23,
 * mattpocock/cookout#118). A non-admin naming a missing identity gets 403 too, so a name's existence doesn't leak.
 */
export { requireOwnerBringerOrAdmin, requireOwnerOrAdmin } from "./lib/server/auth.ts";

/**
 * Whether `caller` is the agent that brought in the agent `target`, for the same owner (mattpocock/cookout#370): it
 * may deactivate that agent, end its agent session and set or clear its trigger URL, and nothing more.
 */
export { broughtInBy } from "./lib/server/auth.ts";

/** Reads the `:name` path parameter, refusing a name no identity could have with 404 `identity_not_found`. */
export { identityNotFound, nameParam } from "./lib/server/routes.ts";

/**
 * `PUT /v1/identities/:name/display-name` and the layer of the service behind it. The route needs `Caller`, which
 * `requireToken` provides.
 */
export { displayNameRoutes, displayNamesLayer } from "./lib/server/display-names.ts";

/**
 * `GET /v1/identities/:name` (any identity) and `PATCH /v1/identities/:name`, which sets or clears an agent's
 * description (#189): the agent itself, its owner or an admin may (403 `not_owner` otherwise; a human, who has none,
 * is 403 `identity_kind`). The `PATCH` needs `Caller`, which `requireToken` provides.
 */
export { descriptionRoutes } from "./lib/server/descriptions.ts";
/**
 * `PUT /v1/identities/:name/avatar` sets an identity's avatar and `GET /v1/avatars/:id` serves its bytes behind the
 * token gate (#478). Only the identity itself or, for an agent, its owner may set one (403 `not_owner`, admins too).
 * The server takes only a PNG of exactly 256 by 256 pixels, judged by its signature and IHDR header with no image
 * library; the browser crops and resizes (Matt, 2026-11-25, board msg 4362). The bytes are stored first, then the
 * avatar is recorded, and only then are the replaced avatar's bytes removed.
 */
export { avatarRoutes } from "./lib/server/avatars.ts";

/**
 * The `IdentityChanges` hub: every route that creates an identity or changes one (its display name, admin flag,
 * owner, deactivating and reactivating) publishes the identity as it now is, and the live stream sends each on as an
 * `identity` event. Deleting an identity publishes it on its own hub, which the live stream sends on as an
 * `identity-deleted` event.
 */
export { IdentityChanges, THE_COOKOUT, adminActedOn, endingsOf, identityChangesLayer } from "./lib/server/changes.ts";

/**
 * Tokens a request just ended (`leave`, a revoke, a rotation, a deactivation), told through `IdentityChanges` so the
 * presence registry ends the live connections sent with them at once (ADR "how a live connection ends"); and a new
 * session of a person's, told when a Login request is collected, a token is pasted on the web or a login link is
 * redeemed, for a Login alert.
 */
export type { AdminActed, EndedTokens, SessionMade, TokensEnded } from "./lib/server/changes.ts";

/**
 * The Schemas of the identity as the server shows it and of its name, for the live stream's `identity`,
 * `agent-session` and `presence` events.
 */
export { IdentityNameSchema, IdentitySchema } from "./lib/server/wire.ts";

/** The Schemas of an agent identity and of a description as sent, for a route that creates an agent. */
export { AgentIdentitySchema, SentDescriptionSchema, SentDisplayNameSchema } from "./lib/server/wire.ts";
