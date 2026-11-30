import { Array as Arr, Effect, String as Str } from "effect";
import { expect, it } from "@effect/vitest";
import {
  identityFixture as identity,
  identityName as nameOf,
  openStore,
  storageLayers,
} from "../../../testing/server.ts";
import { tokenHash } from "../../../identities/index.ts";

const HASH_LENGTH = 64;
const hashA = tokenHash(Str.repeat(HASH_LENGTH)("a"));
const hashB = tokenHash(Str.repeat(HASH_LENGTH)("b"));
const hashC = tokenHash(Str.repeat(HASH_LENGTH)("c"));
const unavailable = { _tag: "StorageUnavailable" };
const matt = identity("matt", { kind: "human" });

it.effect.each(storageLayers)("storage contract ($adapter): a new store has no identities", ({ emptyLayer }) =>
  Effect.gen(function* newStore() {
    const { storage } = yield* openStore(emptyLayer);
    const identities = yield* storage.listIdentities();

    expect(identities).toStrictEqual([]);
  }),
);

it.effect.each(storageLayers)(
  "storage contract ($adapter): an identity is found by name as stored, and a missing name finds nothing",
  ({ layer }) =>
    Effect.gen(function* findByName() {
      const { storage } = yield* openStore(layer);
      yield* storage.createIdentity(identity("zed", { owner: "matt" }), hashA);
      const found = yield* storage.findIdentityByName(nameOf("zed"));
      const missing = yield* storage.findIdentityByName(nameOf("nobody"));

      expect(found).toStrictEqual(identity("zed", { owner: "matt" }));
      expect(missing).toBeUndefined();
    }),
);

it.effect.each(storageLayers)("storage contract ($adapter): identities are created and listed by name", ({ layer }) =>
  Effect.gen(function* createAndList() {
    const { storage } = yield* openStore(layer);
    const agent = yield* storage.createIdentity(identity("zed", { owner: "matt" }), hashA);
    const human = yield* storage.createIdentity(identity("auth-griller", { kind: "human" }), hashB);
    const identities = yield* storage.listIdentities();

    expect([agent, human]).toStrictEqual(["created", "created"]);
    expect(identities).toStrictEqual([identity("auth-griller", { kind: "human" }), matt, identity("zed")]);
  }),
);

it.effect.each(storageLayers)("storage contract ($adapter): the admin flag is kept", ({ layer }) =>
  Effect.gen(function* adminFlag() {
    const { storage } = yield* openStore(layer);
    yield* storage.createIdentity(identity("boss", { admin: true }), hashA);
    const identities = yield* storage.listIdentities();

    expect(identities).toStrictEqual([identity("boss", { admin: true }), matt]);
  }),
);

it.effect.each(storageLayers)(
  "storage contract ($adapter): an identity's kind is kept when it is listed and found by token",
  ({ layer }) =>
    Effect.gen(function* kindKept() {
      const { storage } = yield* openStore(layer);
      yield* storage.createIdentity(identity("ada", { kind: "human" }), hashA);
      yield* storage.createIdentity(identity("bot", { kind: "agent", owner: "ada" }), hashB);
      const identities = yield* storage.listIdentities();
      const found = yield* storage.findIdentityByTokenHash(hashB);

      expect(Arr.map(identities, ({ kind, name }) => [name, kind])).toStrictEqual([
        ["ada", "human"],
        ["bot", "agent"],
        ["matt", "human"],
      ]);
      expect(found).toStrictEqual({ identity: identity("bot", { owner: "ada" }), status: "active" });
    }),
);

it.effect.each(storageLayers)("storage contract ($adapter): a name can be used only once", ({ layer }) =>
  Effect.gen(function* nameOnce() {
    const { storage } = yield* openStore(layer);
    yield* storage.createIdentity(identity("dup", { owner: "matt" }), hashA);
    const second = yield* storage.createIdentity(identity("dup"), hashB);
    const identities = yield* storage.listIdentities();
    const secondHash = yield* storage.findIdentityByTokenHash(hashB);

    expect(second).toBe("name_taken");
    expect(identities).toStrictEqual([identity("dup", { owner: "matt" }), matt]);
    expect(secondHash).toStrictEqual({ status: "unknown" });
  }),
);

it.effect.each(storageLayers)("storage contract ($adapter): a token hash finds its identity", ({ layer }) =>
  Effect.gen(function* hashFindsIdentity() {
    const { storage } = yield* openStore(layer);
    yield* storage.createIdentity(identity("one", { owner: "matt" }), hashA);
    yield* storage.createIdentity(identity("two"), hashB);
    const one = yield* storage.findIdentityByTokenHash(hashA);
    const two = yield* storage.findIdentityByTokenHash(hashB);

    expect(one).toStrictEqual({ identity: identity("one", { owner: "matt" }), status: "active" });
    expect(two).toStrictEqual({ identity: identity("two"), status: "active" });
  }),
);

it.effect.each(storageLayers)(
  "storage contract ($adapter): a token hash that was never stored is unknown",
  ({ layer }) =>
    Effect.gen(function* unknownHash() {
      const { storage } = yield* openStore(layer);
      yield* storage.createIdentity(identity("one"), hashA);
      const found = yield* storage.findIdentityByTokenHash(hashC);

      expect(found).toStrictEqual({ status: "unknown" });
    }),
);

it.effect.each(storageLayers)(
  "storage contract ($adapter): no person's Identity token is kept, whether the person is created or reactivated with one",
  ({ layer }) =>
    Effect.gen(function* noPersonToken() {
      const { storage } = yield* openStore(layer);
      const ada = identity("ada", { kind: "human" });
      yield* storage.createIdentity(ada, hashA);
      yield* storage.deactivateIdentity(ada.name);
      yield* storage.reactivateIdentity(ada.name, hashB);
      const lookups = yield* Effect.forEach([hashA, hashB], storage.findIdentityByTokenHash, { concurrency: 1 });

      expect(lookups).toStrictEqual([{ status: "unknown" }, { status: "unknown" }]);
    }),
);

it.effect.each(storageLayers)("storage contract ($adapter): identities cannot be used in a closed store", ({ layer }) =>
  Effect.gen(function* closedStore() {
    const { close, storage } = yield* openStore(layer);
    yield* close;
    const listed = yield* Effect.flip(storage.listIdentities());
    const created = yield* Effect.flip(storage.createIdentity(identity("late"), hashA));
    const found = yield* Effect.flip(storage.findIdentityByTokenHash(hashA));

    expect([listed, created, found]).toMatchObject([unavailable, unavailable, unavailable]);
  }),
);
