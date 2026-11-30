import { Effect, Option, Predicate, String as Str } from "effect";
import type { HumanIdentity, IdentityName } from "../../index.ts";
import type { LinkedHuman, OidcSubject, StorageUnavailable } from "../../../storage/server.ts";
import { OidcRefused, signInFailed } from "./oidc-provider.ts";
import { isDisplayName, isOwner, tokenHash } from "../../index.ts";
import type { IdentityChanges } from "./auth.ts";
import type { OidcPerson } from "./oidc-provider.ts";
import { Secrets } from "../../../secrets/server.ts";
import { Storage } from "../../../storage/server.ts";
import { announced } from "./auth.ts";
import { now } from "./login-support.ts";

interface NamedHuman {
  readonly name: IdentityName;
  readonly email: string;
  readonly person: OidcPerson;
}

const LOCAL_PART = /^(?<local>[^@]+)@(?<domain>[^@]+)$/u;
const NAME_SEPARATORS = /[._]/gu;

function verifiedEmail(person: OidcPerson, domain: string): Option.Option<string> {
  if (!person.emailVerified) {
    return Option.none();
  }
  const email = Str.toLowerCase(person.email);
  const found = Str.replace(LOCAL_PART, "$<domain>")(email);
  return Option.liftPredicate(email, () => LOCAL_PART.test(email) && found === domain);
}

function nameFrom(email: string): string {
  return Str.replaceAll(NAME_SEPARATORS, "-")(Str.replace(LOCAL_PART, "$<local>")(email));
}

function displayNameFrom(person: OidcPerson): string {
  const named = Str.trim(person.name);
  if (named !== "") {
    return named;
  }
  return Str.trim(`${Str.trim(person.givenName)} ${Str.trim(person.familyName)}`);
}

const newHuman = Effect.fnUntraced(function* newHuman(name: IdentityName, person: OidcPerson) {
  const createdAt = yield* now;
  const displayName = displayNameFrom(person);
  const identity: HumanIdentity = { admin: false, createdAt, kind: "human", name };
  if (isDisplayName(displayName)) {
    return { ...identity, displayName };
  }
  return identity;
});

function createOidcHuman(
  subject: OidcSubject,
  { email, name, person }: NamedHuman,
): Effect.Effect<LinkedHuman, OidcRefused | StorageUnavailable, IdentityChanges | Secrets | Storage> {
  return Effect.gen(function* createLinkedHuman() {
    const storage = yield* Storage;
    const secrets = yield* Secrets;
    const hash = yield* Effect.flatMap(secrets.newToken, secrets.digest);
    const human = yield* newHuman(name, person);
    const link = { ...subject, linkId: tokenHash(hash) };
    const result = yield* storage.createOidcHuman({ ...link, email, human });
    const outcomes = {
      created: Effect.as(announced(human), { identity: human, link }),
      name_taken: Effect.fail(OidcRefused.make({ reason: "name-taken" })),
      subject_taken: signInFailed,
    };
    return yield* outcomes[result];
  });
}

const oidcHuman = Effect.fnUntraced(function* findOrCreateOidcHuman(
  person: OidcPerson,
  issuer: string,
  emailDomain: string,
) {
  const email = yield* Effect.fromOption(verifiedEmail(person, emailDomain)).pipe(Effect.mapError(() => signInFailed));
  const storage = yield* Storage;
  const subject = { issuer, subject: person.subject };
  const old = yield* storage.findOidcHuman(subject);
  if (Predicate.isNotUndefined(old)) {
    return old;
  }
  const readable = Option.liftPredicate(nameFrom(email), isOwner);
  const name = yield* Effect.fromOption(readable).pipe(Effect.mapError(() => signInFailed));
  return yield* createOidcHuman(subject, { email, name, person });
});

export { oidcHuman };
