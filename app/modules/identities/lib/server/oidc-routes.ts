import { DateTime, Duration, Effect, Number as Num, Option, String as Str } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { clientAddress, siteCookieOptions } from "../../../http/server.ts";
import { newOidcProof, oidcAuthorizationUrl, signInFailed, verifiedOidcPerson } from "./oidc-provider.ts";
import { oidcCallbackPath, oidcError, oidcReturn, oidcReturnTo, oidcStartPath } from "../../../oidc/index.ts";
import { AddressLimit } from "./login-support.ts";
import type { Cookies } from "effect/http";
import type { OidcProof } from "./oidc-provider.ts";
import type { OidcSettings } from "./oidc-settings.ts";
import type { Route } from "../../../http/server.ts";
import { isLoopbackUrl } from "./oidc-settings.ts";
import { issueWebSession } from "./session.ts";
import { oidcHuman } from "./oidc-human.ts";
import { sessionCookieName } from "../../index.ts";

const LIFETIME_MINUTES = 10;
const COOKIE_AGE = Duration.minutes(LIFETIME_MINUTES);
const NO_STORE = { "cache-control": "no-store", "referrer-policy": "no-referrer" } as const;
const SEPARATOR = "\n";

type Answer = HttpServerResponse.HttpServerResponse;

interface SignInState extends OidcProof {
  readonly returnTo: string;
}

interface TimedSignIn extends SignInState {
  readonly expiresAt: number;
}

function decodeState(text: string): Option.Option<TimedSignIn> {
  const [expires, nonce = "", state = "", verifier = "", returnTo = ""] = Str.split(SEPARATOR)(text);
  return Option.map(Num.parse(expires), (expiresAt) => ({ expiresAt, nonce, returnTo, state, verifier }));
}

function redirect(location: string): Answer {
  return HttpServerResponse.redirect(location, { headers: NO_STORE });
}

function isSecure(settings: OidcSettings): boolean {
  return new URL(settings.redirectUri).protocol === "https:";
}

function oidcCookieName(settings: OidcSettings): string {
  if (isSecure(settings)) {
    return "__Host-cookout_oidc";
  }
  return "cookout_oidc";
}

function cookieOptions(settings: OidcSettings): NonNullable<Cookies.Cookie["options"]> {
  return { httpOnly: true, path: "/", sameSite: "lax", secure: isSecure(settings) };
}

function sendToBoard(settings: OidcSettings, hash: string, error = ""): Answer {
  const target = new URL("/", settings.redirectUri);
  target.hash = oidcReturnTo(hash);
  if (error !== "") {
    target.searchParams.set(oidcError, error);
  }
  return redirect(target.href);
}

function refusedToBoard(
  settings: OidcSettings,
  hash: string,
): (failure: { readonly reason: string }) => Effect.Effect<Answer> {
  return ({ reason }) => Effect.succeed(sendToBoard(settings, hash, reason));
}

function statePrefix(settings: OidcSettings): string {
  return `cookout-oidc-v1\n${settings.issuer}\n${settings.client}\n${settings.redirectUri}\n`;
}

const currentUrl = Effect.fnUntraced(function* currentUrl(settings: OidcSettings) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  return new URL(request.url, settings.redirectUri);
});

const authorization = Effect.fnUntraced(function* startedAuthorization(settings: OidcSettings, returnTo: string) {
  const proof = newOidcProof();
  const now = yield* DateTime.now;
  const expiresAt = DateTime.toEpochMillis(DateTime.addDuration(now, COOKIE_AGE));
  const { nonce, state, verifier } = proof;
  const value = settings.cipher.seal(
    `${statePrefix(settings)}${String(expiresAt)}\n${nonce}\n${state}\n${verifier}\n${returnTo}`,
  );
  const location = yield* oidcAuthorizationUrl(settings, proof);
  return yield* HttpServerResponse.setCookie(redirect(location), oidcCookieName(settings), value, {
    ...cookieOptions(settings),
    maxAge: COOKIE_AGE,
  });
});

const start = Effect.fnUntraced(function* startSignIn(settings: OidcSettings) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const url = yield* currentUrl(settings);
  const returnTo = oidcReturnTo(url.searchParams.get(oidcReturn) ?? "");
  const onSite = new URL(oidcStartPath, settings.redirectUri);
  if (isLoopbackUrl(onSite) && request.headers["host"] !== onSite.host) {
    onSite.searchParams.set(oidcReturn, returnTo);
    return redirect(onSite.href);
  }
  return yield* authorization(settings, returnTo).pipe(
    Effect.catchTag("OidcRefused", refusedToBoard(settings, returnTo)),
  );
});

const readSignIn = Effect.fnUntraced(function* readSignIn(settings: OidcSettings) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const expected = statePrefix(settings);
  const opened = settings.cipher.open(request.cookies[oidcCookieName(settings)] ?? "");
  const stored = Option.filter(opened, Str.startsWith(expected));
  const state = Option.flatMap(stored, (text) => decodeState(Str.slice(expected.length)(text)));
  const proof = yield* Effect.fromOption(state).pipe(Effect.mapError(() => signInFailed));
  const now = yield* DateTime.now;
  if (proof.expiresAt <= DateTime.toEpochMillis(now)) {
    return yield* signInFailed;
  }
  return proof;
});

const callbackAddress = Effect.fnUntraced(function* callbackAddress(settings: OidcSettings) {
  const url = new URL(settings.redirectUri);
  const returned = yield* currentUrl(settings);
  url.search = returned.search;
  return url;
});

const sessionResponse = Effect.fnUntraced(function* sessionResponse(settings: OidcSettings, proof: SignInState) {
  const url = yield* callbackAddress(settings);
  const person = yield* verifiedOidcPerson({ proof, settings, url });
  const { identity, link } = yield* oidcHuman(person, settings.issuer, settings.emailDomain);
  const clientIp = yield* clientAddress;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { issued, made } = yield* issueWebSession({
    clientIp,
    identity,
    oidcLink: link,
    userAgent: request.headers["user-agent"],
  });
  yield* Effect.fromOption(Option.fromUndefinedOr(made)).pipe(Effect.mapError(() => signInFailed));
  const options = yield* siteCookieOptions;
  return yield* HttpServerResponse.setCookie(sendToBoard(settings, proof.returnTo), sessionCookieName, issued.token, {
    ...options,
    secure: isSecure(settings) || options.secure,
  });
});

const finish = Effect.fnUntraced(function* finishSignIn(settings: OidcSettings) {
  const flow = Effect.gen(function* answerSignIn() {
    const proof = yield* readSignIn(settings);
    return yield* sessionResponse(settings, proof).pipe(
      Effect.catchTag("OidcRefused", refusedToBoard(settings, proof.returnTo)),
    );
  }).pipe(Effect.catchTag("OidcRefused", refusedToBoard(settings, "")));
  return yield* Effect.flatMap(flow, (response: Answer) =>
    HttpServerResponse.expireCookie(response, oidcCookieName(settings), cookieOptions(settings)),
  );
});

const admitted = Effect.flatMap(
  Effect.zip(AddressLimit, clientAddress),
  ([limit, address]: readonly [AddressLimit["Service"], string]) => limit.admit(address),
);

type CallbackNeeds = Exclude<Effect.Services<ReturnType<typeof finish>>, HttpServerRequest.HttpServerRequest>;
type OidcRoute = Route<AddressLimit | CallbackNeeds>;

function oidcRoutes(settings: OidcSettings): readonly OidcRoute[] {
  const startRoute: OidcRoute = {
    handle: () => Effect.andThen(admitted, start(settings)),
    method: "GET",
    path: oidcStartPath,
  };
  const finishRoute: OidcRoute = {
    handle: () => Effect.andThen(admitted, finish(settings)),
    method: "GET",
    path: oidcCallbackPath,
  };
  return [startRoute, finishRoute];
}

export { oidcRoutes };
