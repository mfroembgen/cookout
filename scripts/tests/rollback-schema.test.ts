import { expect, it } from "vitest";
import { rollbackSchemaRefusal } from "../lib/rollback-schema.ts";

const SQLITE = "app/modules/storage/lib/server/migrations.ts";
const POSTGRES = "app/modules/storage/lib/server/postgres-migrations.ts";

function source(...entries: readonly string[]): string {
  return ["const migrations: readonly string[] = [", ...entries.map((entry) => `  ${entry},`), "];"].join("\n");
}

function postgresSource(...entries: readonly string[]): string {
  return ["const postgresMigrations: readonly string[] = [", ...entries.map((entry) => `  ${entry},`), "];"].join("\n");
}

it("rolls back to the previous image when the deploy carried no migration", { timeout: 1000 }, () => {
  expect.hasAssertions();
  expect(
    rollbackSchemaRefusal([
      { deploying: source("`A`", "`B`"), file: SQLITE, previous: source("`A`", "`B`") },
      { deploying: postgresSource("`A`"), file: POSTGRES, previous: postgresSource("`A`") },
    ]),
  ).toBe("");
});

it("gives no rollback when the deploy carried a SQLite migration", { timeout: 1000 }, () => {
  expect.hasAssertions();
  expect(
    rollbackSchemaRefusal([
      { deploying: source("`A`", "`B`", "`C`"), file: SQLITE, previous: source("`A`", "`B`") },
      { deploying: postgresSource("`A`"), file: POSTGRES, previous: postgresSource("`A`") },
    ]),
  ).toBe(`${SQLITE}: the deploy migrates the store to schema version 3, and the previous image runs schema version 2`);
});

it("gives no rollback when the deploy carried a Postgres migration", { timeout: 1000 }, () => {
  expect.hasAssertions();
  expect(
    rollbackSchemaRefusal([
      { deploying: source("`A`"), file: SQLITE, previous: source("`A`") },
      { deploying: postgresSource("`A`", "`B`"), file: POSTGRES, previous: postgresSource("`A`") },
    ]),
  ).toBe(
    `${POSTGRES}: the deploy migrates the store to schema version 2, and the previous image runs schema version 1`,
  );
});

it("gives no rollback when a migrations list can't be read", { timeout: 1000 }, () => {
  expect.hasAssertions();
  expect(rollbackSchemaRefusal([{ deploying: source("`A`"), file: SQLITE, previous: "" }])).toBe(
    `${SQLITE}: found no migrations list in the previous or the deploying commit, so can't tell whether the previous image opens the store`,
  );
});
