import { Context, Effect } from "effect";
import { adminLoggedIn, identityName, loggedIn, testCookoutAdminName } from "./identities.ts";
import type { Booted } from "./booted.ts";
import type { CookoutClient } from "../../../sdk/index.ts";
import type { Secrets } from "../../../secrets/server.ts";
import type { Token } from "../../../identities/index.ts";
import { createCookoutClient } from "../../../sdk/index.ts";

function firstAdminLogIn(services: Context.Context<Secrets>): (started: Booted) => Effect.Effect<Token> {
  return ({ server }) =>
    Effect.orDie(Effect.provideContext(adminLoggedIn(testCookoutAdminName), Context.merge(services, server)));
}

function personLoggedIn({ server, url }: Booted): (name: string) => Effect.Effect<CookoutClient> {
  return (name) =>
    Effect.gen(function* logPersonIn() {
      const seeding = loggedIn(identityName(name));
      const session = yield* Effect.orDie(Effect.provideContext(seeding, server));
      return createCookoutClient({ env: {}, token: session, url });
    });
}

function adminLoggedInAgain(booted: Booted): Effect.Effect<CookoutClient> {
  return personLoggedIn(booted)(testCookoutAdminName);
}

export { adminLoggedInAgain, firstAdminLogIn, personLoggedIn };
