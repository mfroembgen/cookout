import { StorageUnavailable, postgresStorage } from "../../server.ts";
import { emptyPostgresDatabase, onPostgresDatabase, openStore, testSecretsCipher } from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

interface VersionCase {
  readonly message: string;
  readonly version: number;
}

const versions: readonly VersionCase[] = [
  { message: "The database has no readable fork schema version.", version: -1 },
  { message: "The database is at fork schema version 1000. Upgrade cookout.", version: 1000 },
];

it.effect.each(versions)(
  "an invalid fork schema version ($version) prevents the board from opening",
  ({ message, version }) =>
    Effect.scoped(
      Effect.gen(function* invalidForkVersion() {
        const url = yield* emptyPostgresDatabase;
        const layer = postgresStorage({ cipher: testSecretsCipher, url });
        const first = yield* openStore(layer);
        yield* first.close;
        yield* onPostgresDatabase({ statements: [`UPDATE fork_schema_version SET version = ${String(version)}`], url });
        const error = yield* Effect.flip(openStore(layer));

        expect(error).toStrictEqual(StorageUnavailable.make({ message }));
      }),
    ),
);
