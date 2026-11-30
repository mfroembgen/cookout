import { listEntries } from "./migrations-append-only.ts";

interface MigrationListSources {
  readonly deploying: string;
  readonly file: string;
  readonly previous: string;
}

function refusal({ deploying, file, previous }: MigrationListSources): readonly string[] {
  const before = listEntries(previous);
  const after = listEntries(deploying);
  if (!before.found || !after.found) {
    return [
      `${file}: found no migrations list in the previous or the deploying commit, so can't tell whether the previous image opens the store`,
    ];
  }
  if (after.entries.length <= before.entries.length) {
    return [];
  }
  return [
    `${file}: the deploy migrates the store to schema version ${String(after.entries.length)}, and the previous image runs schema version ${String(before.entries.length)}`,
  ];
}

export function rollbackSchemaRefusal(lists: readonly MigrationListSources[]): string {
  return lists.flatMap((list) => refusal(list)).join("; ");
}
