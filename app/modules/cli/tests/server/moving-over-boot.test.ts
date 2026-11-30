import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str } from "effect";
import { answer, freshDatabasePath, startServe } from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import { loginLinkWebPath, redeemLoginLinkPath } from "../../../logins/index.ts";
import type { CommandLineNeeds } from "../../../testing/server.ts";
import { NodeServices } from "@effect/platform-node";
import { request } from "../../../http/client.ts";
import { secretsLive } from "../../../secrets/server.ts";
import { whoamiPath } from "../../../identities/index.ts";

const BEFORE_MOVING_OVER = new URL("../../../storage/tests/server/fixtures/before-moving-over.db", import.meta.url);
const OK = 200;
const AdminLinkLine = Schema.Struct({ admin: Schema.String, expiresAt: Schema.String, loginLink: Schema.String });
const isAdminLinkLine = Schema.is(AdminLinkLine);

interface Redeemed {
  readonly admin: string;
  readonly once: number;
  readonly again: number;
  readonly whoami: unknown;
}

interface Boots {
  readonly first: readonly Redeemed[];
  readonly second: readonly unknown[];
}

const copiedDatabase = Effect.gen(function* copyFixture() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* path.fromFileUrl(BEFORE_MOVING_OVER);
  const copy = yield* freshDatabasePath;
  yield* fs.copyFile(fixture, copy);
  return copy;
}).pipe(Effect.orDie);

function redeemed(url: string, secret: string): Effect.Effect<{ readonly cookie: string; readonly status: number }> {
  return Effect.map(
    answer(() => request({ baseUrl: url, body: { secret }, method: "POST", path: redeemLoginLinkPath })),
    ({ headers, status }) => {
      const [cookie = ""] = headers.getSetCookie();
      return { cookie: Arr.headNonEmpty(Str.split("; ")(cookie)), status };
    },
  );
}

function redeemedTwice(url: string, line: typeof AdminLinkLine.Type): Effect.Effect<Redeemed> {
  return Effect.gen(function* redeemAdminLink() {
    const [, secret = ""] = Str.split(loginLinkWebPath)(line.loginLink);
    const once = yield* redeemed(url, secret);
    const again = yield* redeemed(url, secret);
    const { json } = yield* answer(() =>
      request({ baseUrl: url, headers: { cookie: once.cookie }, method: "GET", path: whoamiPath }),
    );
    return { admin: line.admin, again: again.status, once: once.status, whoami: json } satisfies Redeemed;
  });
}

function bootTwice(): Effect.Effect<Boots, never, CommandLineNeeds> {
  return Effect.scoped(
    Effect.gen(function* firstThenSecondBoot() {
      const database = yield* copiedDatabase;
      const first = yield* startServe({ database, redeemSetupLink: false });
      const links = Arr.filter(first.lines, isAdminLinkLine);
      const used = yield* Effect.forEach(links, (line) => redeemedTwice(first.url, line), { concurrency: 1 });
      yield* first.stop;
      const second = yield* startServe({ database, redeemSetupLink: false });
      return { first: used, second: Arr.filter(second.lines, isAdminLinkLine) };
    }),
  );
}

it.effect(
  "the first boot after moving over prints one login link per active admin, each logging that admin in once, and the next boot prints none",
  () =>
    Effect.gen(function* adminLinksAtBoot() {
      const boots = yield* bootTwice();

      expect(boots).toMatchObject({
        first: [
          { admin: "grace", once: OK, whoami: { identity: { admin: true, name: "grace" } } },
          { admin: "matt", once: OK, whoami: { identity: { admin: true, name: "matt" } } },
        ],
        second: [],
      });
      expect(Arr.map(boots.first, ({ again }) => again === OK)).toStrictEqual([false, false]);
    }).pipe(Effect.provide([NodeServices.layer, secretsLive])),
);
