import { Array as Arr, Effect, Function as Fn, Option, String as Str } from "effect";
import type { IdTokenClaims, Metadata, TestProvider } from "../oidc-provider.ts";
import { TestCookout, answer, testCookout, testOidcContext } from "../../../testing/server.ts";
import { oidcCallbackPath, oidcStartPath } from "../../../oidc/index.ts";
import { request } from "undici";
import { sessionCookieName } from "../../../identities/index.ts";
import { testOidcSettings } from "../oidc-provider.ts";

const PUBLIC_URL = "http://localhost:3101";
const HOST = new URL(PUBLIC_URL).host;
const SUBJECT = { email: "sam.lee@example.com", name: "Sam Lee", sub: "user-sam" };
const NO_COOKIE = "";
const OIDC_COOKIE = "cookout_oidc";

type HttpAnswer = Awaited<ReturnType<typeof request>>;
interface HeadersOnly {
  readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>;
}

function header(name: string): (response: HeadersOnly) => readonly string[] {
  return ({ headers }) => Arr.ensure(headers[name] ?? Arr.empty<string>());
}

function location(response: HeadersOnly): string {
  const addresses = header("location")(response);
  return Option.getOrElse(Arr.head(addresses), Fn.constant(""));
}

function cookie(name: string): (response: HeadersOnly) => string {
  return (response) => {
    const cookies = header("set-cookie")(response);
    const found = Arr.findFirst(cookies, Str.startsWith(`${name}=`));
    const [pair] = Str.split(";")(Option.getOrElse(found, Fn.constant(NO_COOKIE)));
    return pair;
  };
}

function cookieToken(value: string): string {
  const [, raw = ""] = Str.split("=")(value);
  return raw;
}

interface PageRequest {
  readonly baseUrl: string;
  readonly browserCookie: string;
  readonly path: string;
}

function get({ baseUrl, browserCookie, path }: PageRequest): Effect.Effect<HttpAnswer> {
  return answer(() => request(new URL(path, baseUrl), { headers: { cookie: browserCookie, host: HOST } }));
}

interface ProviderConfig {
  readonly claims?: IdTokenClaims;
  readonly publicUrl: string;
  readonly metadata?: Metadata | undefined;
}

function providerSettings({ claims = {}, publicUrl, metadata = {} }: ProviderConfig): Effect.Effect<TestProvider> {
  return Effect.flatMap(testOidcContext(publicUrl), (context) =>
    Effect.promise(() => testOidcSettings({ ...context, claims, metadata, subject: SUBJECT })),
  );
}

const begin = Effect.fnUntraced(function* begin(url: string, host: string = HOST) {
  const startUrl = new URL(`${oidcStartPath}?return=%23%2Fapprove`, url);
  const start = yield* answer(() => request(startUrl, { headers: { host } }));
  yield* answer(() => start.body.dump());
  return start;
});

interface ProviderReturn {
  readonly authorize: Readonly<URL>;
  readonly url: string;
}

function returnedPath({ authorize, url }: ProviderReturn): string {
  const back = new URL(oidcCallbackPath, url);
  back.searchParams.set("code", authorize.searchParams.get("nonce") ?? "");
  back.searchParams.set("state", authorize.searchParams.get("state") ?? "");
  return `${back.pathname}${back.search}`;
}

const signedIn = Effect.fnUntraced(function* signInFromProvider(cookieName: string = OIDC_COOKIE) {
  const { url } = yield* TestCookout;
  const start = yield* begin(url);
  const path = returnedPath({ authorize: new URL(location(start)), url });
  const result = yield* get({ baseUrl: url, browserCookie: cookie(cookieName)(start), path });
  yield* answer(() => result.body.dump());
  return result;
});

const callbackOutcome = Effect.map(signedIn(), (response: HeadersOnly) => ({
  cookie: cookie(sessionCookieName)(response),
  location: location(response),
}));
const refusedOutcome = { cookie: NO_COOKIE, location: `${PUBLIC_URL}/?oidc-error=failed#/approve` } as const;

interface ProviderOptions {
  readonly claims?: IdTokenClaims;
  readonly customize?: (settings: TestProvider) => TestProvider;
  readonly metadata?: Metadata;
  readonly publicUrl?: string;
}

const withOidc = Effect.fnUntraced(function* withOidc<Value, Failure>(
  test: Effect.Effect<Value, Failure, TestCookout>,
  { claims = {}, customize = Fn.identity, metadata, publicUrl = PUBLIC_URL }: ProviderOptions = {},
) {
  const oidc = yield* providerSettings({ claims, metadata, publicUrl });
  const board = testCookout({ oidc: customize(oidc), publicUrl });
  return yield* Effect.provide(test, board);
});

export {
  NO_COOKIE,
  OIDC_COOKIE,
  PUBLIC_URL,
  SUBJECT,
  begin,
  callbackOutcome,
  cookie,
  cookieToken,
  get,
  header,
  location,
  providerSettings,
  refusedOutcome,
  returnedPath,
  signedIn,
  withOidc,
};
