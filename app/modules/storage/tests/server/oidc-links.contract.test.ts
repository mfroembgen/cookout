import { Array as Arr, Effect, Option, Predicate } from "effect";
import { expect, it } from "@effect/vitest";
import { identityName, isoTime, openStore, storageLayers } from "../../../testing/server.ts";
import type { TokenHash } from "../../../identities/index.ts";
import { tokenHash } from "../../../identities/index.ts";

const now = isoTime("2026-01-01T00:00:00.000Z");
const human = { admin: false, createdAt: now, kind: "human", name: identityName("oidc-person") } as const;
const original = { issuer: "https://id.example.test", linkId: tokenHash("first-link"), subject: "first" };
const replacement = { ...original, linkId: tokenHash("next-link"), subject: "next" };
const email = "person@example.test";
const credential = {
  credentialHash: tokenHash("oidc-session"),
  host: "web",
  identity: human.name,
  now,
  oidcLink: original,
  parent: Option.getOrUndefined(Option.none<TokenHash>()),
};

it.effect.each(storageLayers)("storage contract ($adapter): OIDC subjects and names stay exclusive", ({ layer }) =>
  Effect.gen(function* keepSubjectsAndHumansExclusive() {
    const { storage } = yield* openStore(layer);
    const absent = yield* storage.findOidcHuman(original);
    const created = yield* storage.createOidcHuman({ ...original, email, human });
    const duplicate = yield* storage.createOidcHuman({ ...original, email, human });
    const nameTaken = yield* storage.createOidcHuman({ ...replacement, email, human });
    const [stored, unlinked] = yield* Effect.all(
      [storage.findOidcHuman(original), storage.findOidcHuman(replacement)],
      { concurrency: 1 },
    );

    expect(absent).toBeUndefined();
    expect([created, duplicate, nameTaken]).toStrictEqual(["created", "subject_taken", "name_taken"]);
    expect(unlinked).toBeUndefined();
    expect(stored).toMatchObject({ identity: human, link: original });
  }),
);

it.effect.each(storageLayers)("storage contract ($adapter): a stale OIDC link cannot issue a session", ({ layer }) =>
  Effect.gen(function* rejectStaleLink() {
    const { storage } = yield* openStore(layer);
    yield* storage.createOidcHuman({ ...original, email, human });
    yield* storage.deactivateIdentity(human.name);
    const deactivated = yield* storage.issueLoginCredential(credential);
    yield* storage.deleteIdentity(human.name);
    yield* storage.createOidcHuman({ ...replacement, email, human });
    const stale = yield* storage.issueLoginCredential(credential);
    const current = yield* storage.issueLoginCredential({ ...credential, oidcLink: replacement });

    expect(Arr.every([deactivated, stale], Predicate.isUndefined)).toBe(true);
    expect(current).toMatchObject({ identity: human });
  }),
);
