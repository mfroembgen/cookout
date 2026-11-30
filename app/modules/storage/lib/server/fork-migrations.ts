import { Effect, Schema } from "effect";
import { OIDC_LINKS_MIGRATION, POSTGRES_OIDC_LINKS_MIGRATION } from "./oidc-links.ts";
import type { Fails } from "./errors.ts";
import type { PostgresDatabase } from "./adapters/postgres.ts";
import type { SqlDatabase } from "./adapters/sql-database.ts";
import type { SqliteDatabase } from "./adapters/sqlite.ts";
import { StorageUnavailable } from "./errors.ts";

const FIRST_VERSION = 0;
const CURRENT_VERSION = 1;
const FORK_VERSION_TABLE = `CREATE TABLE IF NOT EXISTS fork_schema_version (
  only_row integer PRIMARY KEY CHECK (only_row = 1),
  version integer NOT NULL
)`;
const INIT = "INSERT INTO fork_schema_version (only_row, version) VALUES (1, 0) ON CONFLICT DO NOTHING";
const VERSION = "SELECT version FROM fork_schema_version WHERE only_row = 1";
const UPDATED = "UPDATE fork_schema_version SET version = ? WHERE only_row = 1";
const VersionRow = Schema.Struct({ version: Schema.Int.check(Schema.isGreaterThanOrEqualTo(FIRST_VERSION)) });

const unreadable = StorageUnavailable.make({ message: "The database has no readable fork schema version." });

function migrateFork(db: SqlDatabase, statements: readonly string[]): Fails<void> {
  return Effect.gen(function* migrateForkSchema() {
    yield* db.exec(FORK_VERSION_TABLE);
    yield* db.run(INIT);
    const saved = yield* db.get(VERSION);
    const { version } = yield* Schema.decodeUnknownEffect(VersionRow)(saved).pipe(Effect.mapError(() => unreadable));
    if (version > CURRENT_VERSION) {
      return yield* StorageUnavailable.make({
        message: `The database is at fork schema version ${String(version)}. Upgrade cookout.`,
      });
    }
    if (version === CURRENT_VERSION) {
      return yield* Effect.void;
    }
    yield* Effect.forEach(statements, (statement) => db.exec(statement), { concurrency: 1, discard: true });
    return yield* db.run(UPDATED, CURRENT_VERSION);
  });
}

function migrateForkSqlite(db: SqliteDatabase): Fails<void> {
  return db.transaction(migrateFork(db, [OIDC_LINKS_MIGRATION]));
}

function migrateForkPostgres(db: PostgresDatabase): Fails<void> {
  return db.migrating(migrateFork(db, POSTGRES_OIDC_LINKS_MIGRATION));
}

export { migrateForkPostgres, migrateForkSqlite };
