import { Array as Arr, Effect } from "effect";
import { ada, approvedSession, bob, first, later, made, webSessionPastedWith, withPeople } from "./lineage-seeds.ts";
import { expect, it } from "@effect/vitest";
import { isoTime, openStore, storageLayers } from "../../../testing/server.ts";
import type { StorageUnavailable } from "../../server.ts";
import type { Store } from "./lineage-seeds.ts";
import { tokenHash } from "../../../identities/index.ts";

type Fails<Value> = Effect.Effect<Value, StorageUnavailable>;

const LISTED_SESSIONS = 2;

const [pasted, approvedByPasted] = [tokenHash("hash:pasted"), tokenHash("hash:approved-by-pasted")];

function sessionsWithOneLoggedOut(storage: Store): Fails<void> {
  return Effect.gen(function* seedSessions() {
    yield* withPeople(storage);
    yield* webSessionPastedWith({ hash: pasted, storage });
    yield* approvedSession({ approvedWith: pasted, hash: approvedByPasted, now: later, storage });
    yield* approvedSession({ approvedWith: approvedByPasted, hash: first, now: later, storage });
    yield* storage.revokeLoginCredential(first, later);
  });
}

it.effect.each(storageLayers)(
  "storage contract ($adapter): a person's sessions are listed live only, with the current one and what made each",
  ({ layer }) =>
    Effect.gen(function* listSessions() {
      const { storage } = yield* openStore(layer);
      yield* sessionsWithOneLoggedOut(storage);
      const listed = yield* storage.listSessions({ current: approvedByPasted, identity: ada.name, now: later });
      const bobs = yield* storage.listSessions({ current: approvedByPasted, identity: bob.name, now: later });
      const ids = Arr.map(listed, ({ id }) => id);

      expect(bobs).toStrictEqual([]);
      expect(new Set(ids).size).toBe(LISTED_SESSIONS);
      expect(Arr.map(listed, ({ id: _id, ...rest }) => rest)).toStrictEqual([
        {
          current: false,
          expiresAt: isoTime("2026-04-01T00:00:00.000Z"),
          kind: "web",
          lastUsedAt: made,
          madeAt: made,
          where: "Firefox on macOS",
        },
        {
          current: true,
          expiresAt: isoTime("2026-04-01T00:05:00.000Z"),
          kind: "cli",
          lastUsedAt: later,
          madeAt: later,
          madeBy: { kind: "web", where: "Firefox on macOS" },
          where: `host of ${approvedByPasted}`,
        },
      ]);
    }),
);
