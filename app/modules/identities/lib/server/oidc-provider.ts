import { Array as Arr, Effect, Option, Predicate, Redacted, Schema } from "effect";
import type { ClientAuth, CustomFetch, IDToken } from "openid-client";
import type { OidcSettings, ProviderFetch } from "./oidc-settings.ts";
import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretPost as clientSecretPost,
  customFetch,
  discovery,
  enableNonRepudiationChecks,
  fetchUserInfo,
  None as noClientSecret,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
} from "openid-client";
import { FetchHttpClient } from "effect/http";

class OidcRefused extends Schema.TaggedError<OidcRefused, { readonly brand: unique symbol }>()("OidcRefused", {
  reason: Schema.Literals(["failed", "name-taken"]),
}) {}

const signInFailed = OidcRefused.make({ reason: "failed" });
const TIMEOUT_SECONDS = 10;
const ONE_AUDIENCE = 1;

interface ClientRequest {
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
  readonly method: string;
  readonly redirect: "manual";
  readonly signal?: Readonly<AbortSignal> | undefined;
}

function proxyOn(origin: string, send: ProviderFetch): CustomFetch {
  return (url, { body, headers, method, redirect, signal }: ClientRequest) => {
    const target = new URL(url);
    if (target.origin !== origin || target.username !== "" || target.password !== "") {
      return Promise.reject(signInFailed);
    }
    const sent = Option.map(Option.fromNullishOr(body), String);
    return send(url, { body: Option.getOrNull(sent), headers, method, redirect, signal: signal ?? null });
  };
}

function clientAuthentication(secret: Redacted.Redacted): ClientAuth {
  const value = Redacted.value(secret);
  if (value === "") {
    return noClientSecret();
  }
  return clientSecretPost(value);
}

const discover = Effect.fnUntraced(function* discoverProvider(settings: OidcSettings) {
  const issuer = new URL(settings.issuer);
  const send = yield* FetchHttpClient.Fetch;
  const authentication = clientAuthentication(settings.clientSecret);
  const options = {
    [customFetch]: proxyOn(issuer.origin, settings.fetch ?? send),
    execute: [enableNonRepudiationChecks],
    timeout: TIMEOUT_SECONDS,
  };
  const provider = yield* Effect.tryPromise({
    catch: () => signInFailed,
    try: () => discovery(issuer, settings.client, {}, authentication, options),
  });
  if (provider.serverMetadata().issuer !== settings.issuer) {
    return yield* signInFailed;
  }
  return provider;
});

interface OidcProof {
  readonly nonce: string;
  readonly state: string;
  readonly verifier: string;
}

interface AuthorizationReturn {
  readonly proof: OidcProof;
  readonly settings: OidcSettings;
  readonly url: Readonly<URL>;
}

interface OidcPerson {
  readonly subject: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string;
  readonly givenName: string;
  readonly familyName: string;
}

function textClaim(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  return "";
}

function isForCookout(
  { aud, azp }: Readonly<Pick<IDToken, "azp">> & { readonly aud: string | readonly string[] },
  client: string,
): boolean {
  const audiences = Arr.ensure(aud);
  const onlyThisClient = audiences.length === ONE_AUDIENCE && Arr.every(audiences, (audience) => audience === client);
  return onlyThisClient && (Predicate.isUndefined(azp) || azp === client);
}

const verifiedOidcPerson = Effect.fnUntraced(function* verifyOidcPerson({ proof, settings, url }: AuthorizationReturn) {
  const provider = yield* discover(settings);
  const tokens = yield* Effect.tryPromise({
    catch: () => signInFailed,
    try: () =>
      authorizationCodeGrant(provider, new URL(url), {
        expectedNonce: proof.nonce,
        expectedState: proof.state,
        pkceCodeVerifier: proof.verifier,
      }),
  });
  const claims = yield* Effect.fromNullishOr(tokens.claims()).pipe(Effect.mapError(() => signInFailed));
  if (!isForCookout(claims, settings.client)) {
    return yield* signInFailed;
  }
  const info = yield* Effect.tryPromise({
    catch: () => signInFailed,
    try: () => fetchUserInfo(provider, tokens.access_token, claims.sub),
  });
  const person: OidcPerson = {
    email: textClaim(info.email),
    emailVerified: info.email_verified === true,
    familyName: textClaim(claims["family_name"] ?? info.family_name),
    givenName: textClaim(claims["given_name"] ?? info.given_name),
    name: textClaim(claims["name"] ?? info.name),
    subject: claims.sub,
  };
  return person;
});

const oidcAuthorizationUrl = Effect.fnUntraced(function* authorizationUrl(settings: OidcSettings, proof: OidcProof) {
  const provider = yield* discover(settings);
  const challenge = yield* Effect.tryPromise({
    catch: () => signInFailed,
    try: () => calculatePKCECodeChallenge(proof.verifier),
  });
  const location = yield* Effect.try({
    catch: () => signInFailed,
    try: () =>
      buildAuthorizationUrl(provider, {
        code_challenge: challenge,
        code_challenge_method: "S256",
        nonce: proof.nonce,
        redirect_uri: settings.redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state: proof.state,
      }),
  });
  if (location.protocol !== "https:" || location.origin !== new URL(settings.issuer).origin) {
    return yield* signInFailed;
  }
  return location.href;
});

function newOidcProof(): OidcProof {
  return { nonce: randomNonce(), state: randomState(), verifier: randomPKCECodeVerifier() };
}

export {
  type OidcPerson,
  type OidcProof,
  OidcRefused,
  newOidcProof,
  oidcAuthorizationUrl,
  signInFailed,
  verifiedOidcPerson,
};
