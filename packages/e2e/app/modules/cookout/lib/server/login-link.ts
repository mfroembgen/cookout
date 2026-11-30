import { Cookies, HttpClientRequest } from "effect/http";
import { Effect, Option, String as Str } from "effect";
import type { HttpClient } from "effect/http";

interface LoginLinkAt {
  readonly url: string;
  readonly link: string;
}

interface Redeeming extends LoginLinkAt {
  readonly http: HttpClient.HttpClient;
}

const REDEEM_PATH = "/v1/login-links/redeem";
const LINK_WEB_PATH = "/#/login-link/";
const SESSION_COOKIE = "cookout_session";

function secretOf(link: string): string {
  const [, secret = ""] = Str.split(LINK_WEB_PATH)(link);
  return secret;
}

function sessionFromLoginLink({ http, link, url }: Redeeming): Effect.Effect<string> {
  return Effect.gen(function* redeemLoginLink() {
    const request = yield* HttpClientRequest.bodyJson(HttpClientRequest.post(`${url}${REDEEM_PATH}`), {
      secret: secretOf(link),
    });
    const response = yield* http.execute(request);
    const session = Cookies.getValue(response.cookies, SESSION_COOKIE).pipe(Option.filter(Str.isNonEmpty));
    if (Option.isNone(session)) {
      return yield* Effect.die(new Error(`a login link gave no session: ${String(response.status)}`));
    }
    return session.value;
  }).pipe(Effect.orDie);
}

function loginLinkPage({ link, url }: LoginLinkAt): string {
  return `${url}${LINK_WEB_PATH}${secretOf(link)}`;
}

export { loginLinkPage, sessionFromLoginLink };
