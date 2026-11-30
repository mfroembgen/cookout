import { Array as Arr, Effect } from "effect";
import { Caller, credentialsEnded } from "./auth.ts";
import type { IdentityChanges } from "./auth.ts";
import type { IdentityName } from "../../index.ts";
import { Storage } from "../../../storage/server.ts";
import type { StorageUnavailable } from "../../../storage/server.ts";
import { now } from "./login-support.ts";

export function endBelowDeactivated(
  name: IdentityName,
): Effect.Effect<void, StorageUnavailable, Caller | Storage | IdentityChanges> {
  return Effect.gen(function* endBelowDeactivatedIdentity() {
    const storage = yield* Storage;
    const caller = yield* Caller;
    const at = yield* now;
    const ended = yield* storage.endCredentialsOf(name, at);
    yield* credentialsEnded({ by: caller.name, ended: Arr.filter(ended, ({ identity }) => identity !== name) });
  });
}
