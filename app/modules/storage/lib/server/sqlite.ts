import { Effect, identity } from "effect";
import type { SecretsCipher } from "../../../secrets/server.ts";
import type { StorageService } from "./service.ts";
import { migrateForkSqlite } from "./fork-migrations.ts";
import { openMigrated } from "./migrate-sqlite.ts";
import { sqlStorage } from "./sql-storage.ts";

type Opened = ReturnType<typeof openMigrated>;

interface OpenedStorage {
  readonly db: Effect.Success<Opened>;
  readonly storage: StorageService;
}

interface SqliteOpening {
  readonly path: string;
  readonly cipher: SecretsCipher;
  readonly watch?: (db: Effect.Success<Opened>) => Effect.Success<Opened>;
}

function openSqliteStorage({
  cipher,
  path,
  watch = identity,
}: SqliteOpening): Effect.Effect<OpenedStorage, Effect.Error<Opened>, Effect.Services<Opened>> {
  return Effect.gen(function* openStorage() {
    const migrated = yield* Effect.tap(openMigrated(path), migrateForkSqlite);
    const db = watch(migrated);
    return { db, storage: sqlStorage({ cipher, db }) };
  });
}

export { openSqliteStorage, type SqliteOpening };
