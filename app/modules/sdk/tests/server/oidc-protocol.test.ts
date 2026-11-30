import { Duration, Effect, Option, Redacted } from "effect";
import type { IdTokenClaims, Metadata } from "../oidc-provider.ts";
import {
  NO_COOKIE,
  OIDC_COOKIE,
  PUBLIC_URL,
  begin,
  callbackOutcome,
  cookie,
  get,
  header,
  location,
  refusedOutcome,
  returnedPath,
  signedIn,
  withOidc,
} from "./oidc-flow.ts";
import { TestCookout, answer } from "../../../testing/server.ts";
import { expect, it, vi } from "@effect/vitest";
import { observeClientSecret, withUserInfo } from "../oidc-provider.ts";
import { TestClock } from "effect/testing";
import { oidcStartPath } from "../../../oidc/index.ts";
import { sessionCookieName } from "../../../identities/index.ts";

const SECURE_URL = "https://localhost:3101";
const SECURE_OIDC_COOKIE = "__Host-cookout_oidc";
const LIFETIME_MINUTES = 10;
const SECURE_SESSION: unknown = expect.stringMatching(/^cookout_session=.*; Secure(?:;|$)/iu);
const CLEARED_PROOF: unknown = expect.stringMatching(/^__Host-cookout_oidc=;.*; Secure(?:;|$)/iu);

it.effect("an OIDC start on the local listener sends the browser to the configured board", () =>
  withOidc(
    Effect.gen(function* canonicalBoard() {
      const { url } = yield* TestCookout;
      const started = yield* begin(url, new URL(url).host);

      expect(location(started)).toBe(`${PUBLIC_URL}${oidcStartPath}?return=%23%2Fapprove`);
      expect(header("set-cookie")(started)).toStrictEqual([]);
    }),
  ),
);

const PROXY_BOARD = "https://board.example.test";

it.effect("an OIDC start behind a proxy with a listener Host redirects to the provider and sets the proof cookie", () =>
  withOidc(
    Effect.gen(function* proxiedStart() {
      const { url } = yield* TestCookout;
      const started = yield* begin(url, new URL(url).host);
      const authorize = new URL(location(started));

      expect(authorize.pathname).toBe("/authorize");
      expect(authorize.searchParams.get("redirect_uri")).toBe(`${PROXY_BOARD}/v1/oidc/callback`);
      expect(cookie(SECURE_OIDC_COOKIE)(started)).toMatch(/^__Host-cookout_oidc=.+/u);
    }),
    { publicUrl: PROXY_BOARD },
  ),
);

it.effect("an expired OIDC proof is refused before accepting the callback", () =>
  withOidc(
    Effect.gen(function* refuseExpiredProof() {
      const { url } = yield* TestCookout;
      const start = yield* begin(url);
      const path = returnedPath({ authorize: new URL(location(start)), url });
      yield* TestClock.adjust(Duration.minutes(LIFETIME_MINUTES));
      const refused = yield* get({ baseUrl: url, browserCookie: cookie(OIDC_COOKIE)(start), path });
      yield* answer(() => refused.body.dump());

      expect(cookie(sessionCookieName)(refused)).toBe(NO_COOKIE);
      expect(location(refused)).toBe(`${PUBLIC_URL}/?oidc-error=failed`);
    }),
  ),
);

it.effect("an HTTPS OIDC sign-in sets a secure cookie and clears its host-only proof", () =>
  withOidc(
    Effect.gen(function* secureCookies() {
      const result = yield* signedIn(SECURE_OIDC_COOKIE);
      const cookies = header("set-cookie")(result);

      expect(cookies).toStrictEqual(expect.arrayContaining([SECURE_SESSION, CLEARED_PROOF]));
    }),
    { publicUrl: SECURE_URL },
  ),
);

it.effect("a confidential OIDC client sends the configured secret", () => {
  const secret = "stub-client-secret";
  const posted: string[] = [];
  function capture(value: string): void {
    posted.push(value);
  }
  return withOidc(
    Effect.gen(function* sendClientSecret() {
      const result = yield* signedIn();

      expect(location(result)).toBe(`${PUBLIC_URL}/#/approve`);
      expect(posted).toStrictEqual([secret]);
    }),
    { customize: observeClientSecret({ observe: capture, secret: Redacted.make(secret) }) },
  );
});

const unavailableStarts: readonly { readonly metadata: Metadata; readonly name: string }[] = [
  { metadata: { issuer: "https://wrong.example.test" }, name: "another issuer" },
  { metadata: { issuer: "https://identity.example.test/" }, name: "a differently formatted issuer" },
  { metadata: { authorization_endpoint: Option.getOrUndefined(Option.none()) }, name: "no authorization endpoint" },
  { metadata: { authorization_endpoint: "https://wrong.example.test/auth" }, name: "a foreign authorization endpoint" },
];

it.effect.each(unavailableStarts)("an OIDC provider with $name is refused at discovery", ({ metadata }) =>
  withOidc(
    Effect.gen(function* rejectDiscovery() {
      const { url } = yield* TestCookout;
      const result = yield* begin(url);

      expect(location(result)).toBe(`${PUBLIC_URL}/?oidc-error=failed#/approve`);
      expect(cookie(OIDC_COOKIE)(result)).toBe(NO_COOKIE);
    }),
    { metadata },
  ),
);

it.effect("an unavailable PKCE challenge returns an OIDC refusal", () =>
  withOidc(
    Effect.scoped(
      Effect.gen(function* refuseMissingChallenge() {
        const { url } = yield* TestCookout;
        yield* Effect.acquireRelease(
          Effect.sync(() => vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValueOnce(new Error("no digest"))),
          (digest: { readonly mockRestore: () => void }) =>
            Effect.sync(() => {
              digest.mockRestore();
            }),
        );
        const result = yield* begin(url);

        expect(location(result)).toBe(`${PUBLIC_URL}/?oidc-error=failed#/approve`);
        expect(cookie(OIDC_COOKIE)(result)).toBe(NO_COOKIE);
      }),
    ),
  ),
);

it.effect("an OIDC provider with a foreign token endpoint is refused", () =>
  withOidc(
    Effect.gen(function* refuseForeignEndpoint() {
      const result = yield* callbackOutcome;

      expect(result).toStrictEqual(refusedOutcome);
    }),
    { metadata: { token_endpoint: "https://wrong.example.test/token" } },
  ),
);

it.effect("an OIDC callback requires the UserInfo subject to match the signed token", () =>
  withOidc(
    Effect.gen(function* refuseUnrelatedUserInfo() {
      const result = yield* callbackOutcome;

      expect(result).toStrictEqual(refusedOutcome);
    }),
    { customize: withUserInfo({ email: "sam.lee@example.com", email_verified: true, sub: "another-subject" }) },
  ),
);

it.effect.each([
  {
    claims: { aud: ["cookout-test", "another-client"], azp: "cookout-test" },
    name: "two audiences and Cookout as its authorized party",
  },
  { claims: { azp: "another-client" }, name: "a different authorized party" },
])("an OIDC token with $name is refused", ({ claims }: { readonly claims: IdTokenClaims }) =>
  withOidc(
    Effect.gen(function* refuseInvalidToken() {
      const result = yield* callbackOutcome;

      expect(result).toStrictEqual(refusedOutcome);
    }),
    { claims },
  ),
);
