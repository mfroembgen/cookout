import { Array as Arr, Effect, Predicate } from "effect";
import {
  emptyPostgresDatabase,
  identityFixture,
  isoTime,
  onPostgresDatabase,
  openStore,
  testSecretsCipher,
} from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import { UNDO_MOVING_OVER } from "./moving-over-undo.ts";
import { postgresStorage } from "../../server.ts";
import { tokenHash } from "../../../identities/index.ts";

const ada = identityFixture("ada", { kind: "human" });
const matt = identityFixture("matt", { admin: true, kind: "human" });
const triage = identityFixture("triage", { kind: "agent", owner: "ada" });
const people = [ada.name, matt.name];
const now = isoTime("2026-01-03T00:00:00.000Z");
const [adaToken, mattToken, triageToken, adaSession] = [
  tokenHash("hash:ada"),
  tokenHash("hash:matt"),
  tokenHash("hash:triage"),
  tokenHash("hash:ada-session"),
];
const BEFORE_MOVING_OVER = [
  ...UNDO_MOVING_OVER,
  `INSERT INTO tokens (token_hash, identity_name, revoked) VALUES ('${adaToken}', 'ada', FALSE), ('${mattToken}', 'matt', FALSE)`,
  `INSERT INTO admin_setting (only_row, identity_name, token_hash) VALUES (1, 'matt', '${mattToken}')`,
  `INSERT INTO agent_keys (hash, identity_name, name) VALUES ('${triageToken}', 'triage', 'legacy')`,
  `INSERT INTO credential_lineage (hash, public_id, kind, identity_name, parent_hash, made_at)
   VALUES ('${triageToken}', '00000000000000aa', 'agent key', 'triage', NULL, '${now}')`,
  `UPDATE credential_lineage SET parent_hash = '${adaToken}' WHERE hash = '${adaSession}'`,
  "UPDATE schema_version SET version = version - 1",
];

it.effect(
  "after moving over on Postgres, a person's Identity token is unknown, their session is a root that still works, an agent's legacy key still works, and each admin awaits one login link",
  () =>
    Effect.scoped(
      Effect.gen(function* upgradeMovingOver() {
        const url = yield* emptyPostgresDatabase;
        const first = yield* openStore(postgresStorage({ cipher: testSecretsCipher, url }));
        yield* Effect.forEach([ada, matt], (person) => first.storage.createIdentity(person), { concurrency: 1 });
        yield* first.storage.createIdentity(triage, triageToken);
        yield* first.storage.issueLoginCredential({
          credentialHash: adaSession,
          host: "ada-laptop",
          identity: ada.name,
          now,
          parent: adaToken,
        });
        yield* Effect.andThen(first.close, onPostgresDatabase({ statements: BEFORE_MOVING_OVER, url }));
        const { close, storage } = yield* openStore(postgresStorage({ cipher: testSecretsCipher, url }));
        const seen = yield* Effect.all(
          {
            awaiting: Effect.forEach(people, storage.takeAdminAwaitingLoginLink, { concurrency: 1 }),
            awaitingAgain: Effect.forEach(people, storage.takeAdminAwaitingLoginLink, { concurrency: 1 }),
            legacy: storage.useAgentKey({ hash: triageToken, now }),
            listed: Effect.map(
              storage.listSessions({ current: adaSession, identity: ada.name, now }),
              Arr.map(({ madeBy }) => Predicate.isUndefined(madeBy)),
            ),
            lookups: Effect.forEach(
              [adaToken, mattToken, triageToken],
              (hash) => Effect.map(storage.findIdentityByTokenHash(hash), ({ status }) => status),
              { concurrency: 1 },
            ),
            session: Effect.map(storage.useLoginCredential({ hash: adaSession, now }), ({ status }) => status),
          },
          { concurrency: 1 },
        );
        yield* close;

        expect(seen).toStrictEqual({
          awaiting: [false, true],
          awaitingAgain: [false, false],
          legacy: "used",
          listed: [true],
          lookups: ["unknown", "unknown", "active"],
          session: "active",
        });
      }),
    ),
);
