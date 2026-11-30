import { Array as Arr, Effect } from "effect";
import {
  NO_COOKIE,
  PUBLIC_URL,
  cookie,
  cookieToken,
  get,
  location,
  providerSettings,
  signedIn,
  withOidc,
} from "./oidc-flow.ts";
import { TestCookout, answer, legacyOidcDatabase, testCookout } from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import { sessionCookieName, whoamiPath } from "../../../identities/index.ts";
import { NodeServices } from "@effect/platform-node";
import { sessionsPath } from "../../../logins/index.ts";

const OK = 200;
const UNAUTHORIZED = 401;
const configuredOidc = providerSettings({ publicUrl: PUBLIC_URL });

it.effect("a new OIDC subject creates a new human and returns to the approval page", () =>
  withOidc(
    Effect.gen(function* newHumanFromOidc() {
      const { url } = yield* TestCookout;
      const response = yield* signedIn();
      const loggedIn = yield* get({
        baseUrl: url,
        browserCookie: cookie(sessionCookieName)(response),
        path: whoamiPath,
      });
      const identity = yield* answer(() => loggedIn.body.json());

      expect(location(response)).toBe(`${PUBLIC_URL}/#/approve`);
      expect(identity).toMatchObject({
        identity: { admin: false, displayName: "Sam Lee", kind: "human", name: "sam-lee" },
      });
    }),
  ),
);

it.effect("an OIDC cookie names the current web session in the person's sessions", () =>
  withOidc(
    Effect.gen(function* listOidcSession() {
      const { url } = yield* TestCookout;
      const response = yield* signedIn();
      const listed = yield* get({
        baseUrl: url,
        browserCookie: cookie(sessionCookieName)(response),
        path: sessionsPath,
      });
      const sessions = yield* answer(() => listed.body.json());

      expect(listed.statusCode).toBe(OK);
      expect(sessions).toMatchObject({ sessions: [{ current: true, kind: "web" }] });
    }),
  ),
);

it.effect("revoking an OIDC web session refuses its old cookie", () =>
  withOidc(
    Effect.gen(function* revokeOidcSession() {
      const cookout = yield* TestCookout;
      const response = yield* signedIn();
      const held = cookie(sessionCookieName)(response);
      const client = cookout.clientFor(cookieToken(held));
      const { sessions } = yield* answer(() => client.listSessions());
      const current = yield* Effect.fromOption(Arr.head(sessions));
      yield* answer(() => client.revokeSession(current.id));
      const refused = yield* get({ baseUrl: cookout.url, browserCookie: held, path: whoamiPath });
      yield* answer(() => refused.body.dump());

      expect(refused.statusCode).toBe(UNAUTHORIZED);
    }),
  ),
);

it.effect("an OIDC subject cannot claim a pre-existing human with the same name", () =>
  withOidc(
    Effect.gen(function* rejectNameCollision() {
      const cookout = yield* TestCookout;
      const existing = yield* cookout.createIdentity("sam-lee", { kind: "human" });
      const response = yield* signedIn();
      const unchanged = yield* answer(() => existing.client.whoami());

      expect(cookie(sessionCookieName)(response)).toBe(NO_COOKIE);
      expect(location(response)).toBe(`${PUBLIC_URL}/?oidc-error=name-taken#/approve`);
      expect(unchanged.identity).toStrictEqual(existing.identity);
    }),
  ),
);

it.effect("a migrated OIDC subject reaches its original human when the verified email changes", () =>
  Effect.gen(function* openLegacyLink() {
    const sqlitePath = yield* legacyOidcDatabase;
    const oidc = yield* configuredOidc;
    yield* Effect.gen(function* signInAsAda() {
      const { url } = yield* TestCookout;
      const response = yield* signedIn();
      const loggedIn = yield* get({
        baseUrl: url,
        browserCookie: cookie(sessionCookieName)(response),
        path: whoamiPath,
      });
      const identity = yield* answer(() => loggedIn.body.json());

      expect(identity).toMatchObject({ identity: { kind: "human", name: "ada" } });
    }).pipe(Effect.provide(testCookout({ oidc, publicUrl: PUBLIC_URL, sqlitePath })));
  }).pipe(Effect.provide(NodeServices.layer)),
);
