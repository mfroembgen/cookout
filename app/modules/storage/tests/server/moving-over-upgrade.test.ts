import { Array as Arr, Effect, FileSystem, Path, Predicate } from "effect";
import { expect, it } from "@effect/vitest";
import { freshDatabasePath, identityName, isoTime, openStore, testSecretsCipher } from "../../../testing/server.ts";
import { NodeServices } from "@effect/platform-node";
import { sqliteStorage } from "../../server.ts";
import { tokenHash } from "../../../identities/index.ts";

const BEFORE_MOVING_OVER = new URL("fixtures/before-moving-over.db", import.meta.url);
const ada = identityName("ada");
const people = [ada, identityName("grace"), identityName("matt")];
const now = isoTime("2026-01-03T00:00:00.000Z");
const [adaToken, mattToken, graceToken, triageToken] = [
  tokenHash("hash:ada"),
  tokenHash("hash:matt"),
  tokenHash("hash:grace"),
  tokenHash("hash:triage"),
];
const [adaWeb, adaCli] = [tokenHash("hash:ada-web"), tokenHash("hash:before-the-upgrade")];

const copiedDatabase = Effect.gen(function* copyFixture() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* path.fromFileUrl(BEFORE_MOVING_OVER);
  const copy = yield* freshDatabasePath;
  yield* fs.copyFile(fixture, copy);
  return copy;
}).pipe(Effect.orDie);

it.live(
  "after moving over on SQLite, a person's Identity token is unknown, their sessions are roots that still work, and an agent's legacy key still works",
  () =>
    Effect.gen(function* upgradeSqlite() {
      const { storage } = yield* Effect.flatMap(copiedDatabase, (path) =>
        openStore(sqliteStorage({ cipher: testSecretsCipher, path })),
      );
      const seen = yield* Effect.all(
        {
          awaiting: Effect.forEach(people, storage.takeAdminAwaitingLoginLink, { concurrency: 1 }),
          awaitingAgain: Effect.forEach(people, storage.takeAdminAwaitingLoginLink, { concurrency: 1 }),
          legacy: storage.useAgentKey({ hash: triageToken, now }),
          listed: Effect.map(
            storage.listSessions({ current: adaWeb, identity: ada, now }),
            Arr.map(({ kind, madeBy }) => ({ kind, root: Predicate.isUndefined(madeBy) })),
          ),
          lookups: Effect.forEach(
            [adaToken, mattToken, graceToken, triageToken],
            (hash) => Effect.map(storage.findIdentityByTokenHash(hash), ({ status }) => status),
            { concurrency: 1 },
          ),
          sessions: Effect.forEach(
            [adaWeb, adaCli],
            (hash) => Effect.map(storage.useLoginCredential({ hash, now }), ({ status }) => status),
            { concurrency: 1 },
          ),
        },
        { concurrency: 1 },
      );

      expect(seen).toStrictEqual({
        awaiting: [false, true, true],
        awaitingAgain: [false, false, false],
        legacy: "used",
        listed: [
          { kind: "cli", root: true },
          { kind: "web", root: true },
        ],
        lookups: ["unknown", "unknown", "unknown", "active"],
        sessions: ["active", "active"],
      });
    }).pipe(Effect.provide(NodeServices.layer)),
);
