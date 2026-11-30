import type { CliResult, CommandLineNeeds } from "../../../testing/server.ts";
import { Effect, Option, pipe } from "effect";
import {
  TestCookout,
  answer,
  commandLineServices,
  freshStateFolder,
  runCookout,
  testCookout,
} from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";

const ONE_AT_A_TIME = { concurrency: 1 } as const;
const PAGE_OF_ONE = 1;
const EXIT_FAILURE = 1;

const annRepliesToTheOlder = Effect.gen(function* annPosts() {
  const cookout = yield* TestCookout;
  const ann = yield* cookout.createIdentity("ann");
  const folder = yield* freshStateFolder;
  yield* answer(() => ann.client.createChannel({ name: "grill" }));
  const { message: older } = yield* answer(() => ann.client.createMessage({ channel: "grill", text: "older" }));
  yield* answer(() => ann.client.createMessage({ channel: "grill", text: "newer" }));
  yield* answer(() => ann.client.createMessage({ channel: "grill", replyTo: older.id, text: "bump" }));
  const env: Readonly<Record<string, string>> = {
    COOKOUT_STATE_DIR: folder,
    COOKOUT_TOKEN: ann.token,
    COOKOUT_URL: cookout.url,
  };
  return { ann, env };
});

function runAll(
  env: Readonly<Record<string, string>>,
  commandLines: readonly (readonly string[])[],
): Effect.Effect<readonly CliResult[], never, CommandLineNeeds> {
  return pipe(
    commandLines,
    Effect.forEach((args) => runCookout({ args, env }), ONE_AT_A_TIME),
  );
}

it.effect("cookout message list --sort lists a channel's threads in that order, and pages with --cursor", () =>
  Effect.gen(function* listSorted() {
    const { ann, env } = yield* annRepliesToTheOlder;
    const active = yield* answer(() => ann.client.listMessages("grill", { sort: "active" }));
    const first = yield* answer(() => ann.client.listMessages("grill", { limit: PAGE_OF_ONE, sort: "least-active" }));
    const rest = yield* answer(() =>
      ann.client.listMessages("grill", { cursor: String(first.cursor), sort: "least-active" }),
    );
    const results = yield* runAll(env, [
      ["message", "list", "grill", "--sort", "active"],
      ["message", "list", "grill", "--sort", "least-active", "--limit", String(PAGE_OF_ONE)],
      ["message", "list", "grill", "--sort", "least-active", "--cursor", String(first.cursor)],
    ]);

    expect(results).toMatchObject([
      { exitCode: 0, stdoutJson: active },
      { exitCode: 0, stdoutJson: first },
      { exitCode: 0, stdoutJson: rest },
    ]);
    expect(active.messages).toMatchObject([{ text: "newer" }, { text: "older" }]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("cookout message list --help lists the sorts, and an unknown one is refused", () =>
  Effect.gen(function* listHelp() {
    const { env } = yield* annRepliesToTheOlder;
    const [help, unknown] = yield* runAll(env, [
      ["message", "list", "--help"],
      ["message", "list", "grill", "--sort", "newest"],
    ]);

    expect(help).toBeDefined();
    expect(Option.getOrThrow(Option.fromNullishOr(help)).stdout).toMatch(
      /--sort[\s\S]*posted[\s\S]*active[\s\S]*least-active/u,
    );
    expect(unknown).toMatchObject({ exitCode: EXIT_FAILURE });
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);
