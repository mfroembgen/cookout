import { Array as Arr, Console, Effect, Function, Option, String as Str } from "effect";
import { consoleLoginLink, setupLinkFor } from "../../../identities/server.ts";
import { printLine, refused } from "./output.ts";
import type { CommandFailed } from "./output.ts";
import type { IdentityChanges } from "../../../identities/server.ts";
import type { IdentityName } from "../../../identities/index.ts";
import type { Secrets } from "../../../secrets/server.ts";
import type { ServedStorage } from "./serve-stores.ts";
import { Storage } from "../../../storage/server.ts";
import type { StorageUnavailable } from "../../../storage/server.ts";
import { isRefusal } from "./admin.ts";
import { serverUrl } from "../../../http/server.ts";

const retiredAdminSettingWarning =
  "COOKOUT_ADMIN_TOKEN and COOKOUT_ADMIN_NAME are ignored: an admin logs in with a login link (cookout admin login-link <name>), so unset them.";

function retiredAdminSettingWarned(set: boolean): Effect.Effect<void> {
  return Effect.when(Console.error(retiredAdminSettingWarning), Effect.succeed(set)).pipe(Effect.asVoid);
}

function storageUnavailable(
  redact: (text: string) => string,
): (failure: { readonly message: string }) => Effect.Effect<never, CommandFailed> {
  return ({ message }) => {
    const unavailable = { code: "storage_unavailable", message: redact(message) };
    return refused(unavailable);
  };
}

function originOf(publicUrl: string | undefined, url: string): string {
  return Option.getOrElse(Option.filter(Option.fromUndefinedOr(publicUrl), Str.isNonEmpty), () => url);
}

function setupLinkPrinted(
  origin: string,
): Effect.Effect<void, Effect.Error<ReturnType<typeof setupLinkFor>>, Storage | Secrets> {
  return Effect.flatMap(setupLinkFor(origin), (made) =>
    Effect.forEach(Option.toArray(made), ({ expiresAt, link }) => printLine({ expiresAt, setupLink: link }), {
      concurrency: 1,
      discard: true,
    }),
  );
}

type Announced = Effect.Effect<
  void,
  CommandFailed,
  Storage | Secrets | IdentityChanges | Effect.Services<typeof serverUrl>
>;

function adminLoginLinkPrinted(
  origin: string,
): (name: IdentityName) => Effect.Effect<void, StorageUnavailable, Storage | Secrets | IdentityChanges> {
  return (name) =>
    consoleLoginLink({ name, origin }).pipe(
      Effect.flatMap(({ expiresAt, link }) => printLine({ admin: name, expiresAt, loginLink: link })),
      Effect.catchIf(isRefusal, Function.constant(Effect.void)),
    );
}

function adminLoginLinksPrinted(
  origin: string,
): Effect.Effect<void, StorageUnavailable, Storage | Secrets | IdentityChanges> {
  return Effect.gen(function* printAdminLoginLinks() {
    const storage = yield* Storage;
    const identities = yield* storage.listIdentities();
    const admins = Arr.filter(identities, ({ admin }) => admin);
    const awaiting = yield* Effect.filter(admins, ({ name }) => storage.takeAdminAwaitingLoginLink(name));
    yield* Effect.forEach(awaiting, ({ name }) => adminLoginLinkPrinted(origin)(name), {
      concurrency: 1,
      discard: true,
    });
  });
}

function announced({
  publicUrl,
  served,
}: {
  readonly publicUrl: string | undefined;
  readonly served: ServedStorage;
}): Announced {
  return Effect.gen(function* announceStarted() {
    const url = yield* serverUrl;
    const origin = originOf(publicUrl, url);
    yield* setupLinkPrinted(origin);
    yield* adminLoginLinksPrinted(origin);
    yield* printLine({ database: served.database, listening: url });
  }).pipe(Effect.catchTag("StorageUnavailable", storageUnavailable(served.redact)));
}

export { announced, retiredAdminSettingWarned, storageUnavailable };
