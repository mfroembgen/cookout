import { Clock, Effect, FileSystem, Path, Redacted } from "effect";
import type { Scope } from "effect";
import { freshDatabasePath } from "./storage.ts";
import { oidcSettingsFor } from "../../../identities/server.ts";
import { testSecretsCipher } from "./secrets-key.ts";

const LEGACY_STORE = new URL("../../../storage/tests/server/fixtures/before-oidc-links.db", import.meta.url);
const environment = {
  client: "cookout-test",
  clientSecret: Redacted.make(""),
  emailDomain: "example.com",
  issuer: "https://identity.example.test",
  label: "Google",
} as const;

const testOidcContext = Effect.fnUntraced(function* testOidcContext(publicUrl: string) {
  const settings = oidcSettingsFor({ cipher: testSecretsCipher, environment, publicUrl });
  const configured = yield* Effect.fromOption(settings).pipe(Effect.orDie);
  const milliseconds = yield* Effect.provideService(Clock.currentTimeMillis, Clock.Clock, Clock.Clock.defaultValue());
  return { configured, milliseconds } as const;
});

const legacyOidcDatabase: Effect.Effect<string, never, FileSystem.FileSystem | Path.Path | Scope.Scope> = Effect.gen(
  function* copyLegacyDatabase() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const source = yield* path.fromFileUrl(LEGACY_STORE);
    const target = yield* freshDatabasePath;
    yield* fs.copyFile(source, target);
    return target;
  },
).pipe(Effect.orDie);

export { legacyOidcDatabase, testOidcContext };
