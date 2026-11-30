import { SUBJECT, callbackOutcome, cookie, cookieToken, refusedOutcome, signedIn, withOidc } from "./oidc-flow.ts";
import { TestCookout, answer } from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { sessionCookieName } from "../../../identities/index.ts";
import { withUserInfo } from "../oidc-provider.ts";

interface EmailCase {
  readonly email: string;
  readonly email_verified: boolean;
}

const emails: readonly EmailCase[] = [
  { email: "sam.lee@example.com", email_verified: false },
  { email: "sam.lee@elsewhere.test", email_verified: true },
  { email: "sam/lee@example.com", email_verified: true },
];

it.effect.each(emails)("an ineligible OIDC email is refused ($email, verified $email_verified)", (info) =>
  withOidc(
    Effect.gen(function* refuseIneligibleProfile() {
      const result = yield* callbackOutcome;

      expect(result).toStrictEqual(refusedOutcome);
    }),
    { customize: withUserInfo({ ...info, sub: SUBJECT.sub }) },
  ),
);

interface NamesCase {
  readonly family: string;
  readonly given: string;
  readonly shown?: string;
}

const names: readonly NamesCase[] = [
  { family: " Lee ", given: " Sam ", shown: "Sam Lee" },
  { family: "", given: "" },
];

it.effect.each(names)("an OIDC human can have optional profile names ($given $family)", ({ given, family, shown }) =>
  withOidc(
    Effect.gen(function* readOptionalProfile() {
      const { clientFor } = yield* TestCookout;
      const result = yield* signedIn();
      const session = cookieToken(cookie(sessionCookieName)(result));
      const client = clientFor(session);
      const { identity } = yield* answer(client.whoami);

      expect(identity).toMatchObject({ kind: "human", name: "sam-lee" });
      expect(identity.displayName).toBe(shown);
    }),
    {
      customize: withUserInfo({
        email: SUBJECT.email,
        email_verified: true,
        family_name: family,
        given_name: given,
        sub: SUBJECT.sub,
      }),
    },
  ),
);

it.effect("a deactivated OIDC-linked human cannot get another web session", () =>
  withOidc(
    Effect.gen(function* refuseDeactivatedPerson() {
      const cookout = yield* TestCookout;
      yield* signedIn();
      yield* answer(() => cookout.client.deactivateIdentity("sam-lee"));
      const result = yield* callbackOutcome;

      expect(result).toStrictEqual(refusedOutcome);
    }),
  ),
);
