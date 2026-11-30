import { Effect, Ref } from "effect";
import type { MemoryLineage } from "./credential-lineage-memory.ts";
import type { MemoryOidcLinks } from "./oidc-links.ts";
import type { Scope } from "effect";
import { StorageUnavailable } from "./errors.ts";
import { memoryOidcLinks } from "./oidc-links.ts";
import { newMemoryLineage } from "./credential-lineage-memory.ts";

export type MemoryState = {
  readonly ensureOpen: Effect.Effect<void, StorageUnavailable>;
  readonly lineage: MemoryLineage;
  readonly oidcLinks: MemoryOidcLinks;
};

export const openMemoryState: Effect.Effect<MemoryState, never, Scope.Scope> = Effect.gen(function* () {
  const closed = yield* Effect.acquireRelease(Ref.make(false), (ref) => Ref.set(ref, true));
  const ensureOpen = Ref.get(closed).pipe(
    Effect.flatMap((isClosed) =>
      isClosed ? Effect.fail(new StorageUnavailable({ message: "The in-memory store is closed." })) : Effect.void,
    ),
  );
  return { ensureOpen, lineage: newMemoryLineage(), oidcLinks: memoryOidcLinks() };
});
