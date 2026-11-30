import { Effect, FileSystem } from "effect";
import {
  TestCookout,
  afterReadingSession,
  agentSessionStateFiles,
  answer,
  commandLineServices,
  freshStateFolder,
  runCookout,
  testCookout,
} from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import type { CommandLineNeeds } from "../../../testing/server.ts";

const EXIT_SUCCESS = 0;
const JOIN = ["join", "--as", "agent"];
const JOIN_WITH_WAKE = [...JOIN, "--wake", "--", "old-wake"];
const RUNNER_STATUS = ["runner", "status", "--json"];
const WHOAMI = ["whoami"];
const joined = { exitCode: 0, stdoutJson: { identity: "agent" } };
const asAgent = { exitCode: 0, stdoutJson: { identity: { name: "agent" }, source: "agent session token" } };
const notJoined = { exitCode: 1, stderrJson: { error: { code: "not_joined" } } };

const scopeJoin = Effect.fnUntraced(function* prepareJoin(args: readonly string[] = JOIN) {
  const cookout = yield* TestCookout;
  const { token } = yield* cookout.createIdentity("agent");
  const folder = yield* freshStateFolder;
  const env = { CODEX_THREAD_ID: "first", COOKOUT_STATE_DIR: folder, COOKOUT_URL: cookout.url };
  const join = runCookout({ args, env: { ...env, COOKOUT_TOKEN: token } });
  const result = yield* join;
  const revoke = answer(() => cookout.client.revokeAgentSession("agent"));
  return { env, join, result, revoke };
});

it.effect("each Codex thread only sees its own joined agent session", () =>
  Effect.gen(function* seeJoinedThread() {
    const { env, result } = yield* scopeJoin();
    const first = yield* runCookout({ args: WHOAMI, env });
    const other = { ...env, CODEX_THREAD_ID: "second" };
    const second = yield* runCookout({ args: WHOAMI, env: other });
    const absent = yield* runCookout({
      args: WHOAMI,
      env: { ...other, COOKOUT_STATE_DIR: `${env.COOKOUT_STATE_DIR}/missing` },
    });

    expect(result.stderrJson).toBe("");
    expect([result, first, second, absent]).toMatchObject([joined, asAgent, notJoined, notJoined]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("join replaces a stored session whose agent session the board has revoked", () =>
  Effect.gen(function* rejoinAfterRevocation() {
    const { env, join, result, revoke } = yield* scopeJoin();
    yield* revoke;
    const again = yield* join;
    const after = yield* runCookout({ args: WHOAMI, env });

    expect(again.stderrJson).toBe("");
    expect([result, again, after]).toMatchObject([joined, joined, asAgent]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("a deactivated agent's stored token allows switching agents and leaving", () =>
  Effect.gen(function* leaveDeactivated() {
    const cookout = yield* TestCookout;
    const { env } = yield* scopeJoin();
    const next = yield* cookout.createIdentity("next-agent");
    yield* answer(() => cookout.client.deactivateIdentity("agent"));
    const switched = yield* runCookout({
      args: ["join", "--as", "next-agent"],
      env: { ...env, COOKOUT_TOKEN: next.token },
    });
    yield* answer(() => cookout.client.deactivateIdentity("next-agent"));
    const left = yield* runCookout({ args: ["leave"], env });
    const after = yield* runCookout({ args: WHOAMI, env });

    expect([switched, left, after]).toMatchObject([
      { exitCode: 0, stdoutJson: { identity: "next-agent" } },
      { exitCode: 0, stdoutJson: { revoked: true } },
      notJoined,
    ]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("a replacement join without a wake command discards the old agent's registration", () =>
  Effect.gen(function* replaceRegisteredAgent() {
    const cookout = yield* TestCookout;
    const { token } = yield* cookout.createIdentity("agent");
    const next = yield* cookout.createIdentity("next-agent");
    const env = {
      CODEX_THREAD_ID: "first",
      COOKOUT_STATE_DIR: yield* freshStateFolder,
      COOKOUT_URL: cookout.url,
    };
    const first = yield* runCookout({
      args: [...JOIN, "--wake", "--", "old-wake"],
      env: { ...env, COOKOUT_TOKEN: token },
    });
    yield* answer(() => cookout.client.revokeAgentSession("agent"));
    const switched = yield* runCookout({
      args: ["join", "--as", "next-agent"],
      env: { ...env, COOKOUT_TOKEN: next.token },
    });
    const status = yield* runCookout({ args: ["runner", "status", "--json"], env });

    expect([first, switched, status]).toMatchObject([
      { ...joined, stdoutJson: { identity: "agent", registration: { agent: "agent" } } },
      { exitCode: 0, stdoutJson: { identity: "next-agent" } },
      { exitCode: 0, stdoutJson: { registrations: [] } },
    ]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("a join without wake clears a registration left behind by an older CLI", () =>
  Effect.gen(function* clearLegacyRegistration() {
    const cookout = yield* TestCookout;
    const { env, result } = yield* scopeJoin();
    const [saved = ""] = yield* agentSessionStateFiles(env.COOKOUT_STATE_DIR);
    const registered = yield* runCookout({ args: ["runner", "register", "--", "old-wake"], env });
    const next = yield* cookout.createIdentity("next-agent");
    yield* answer(() => cookout.client.deactivateIdentity("agent"));
    yield* FileSystem.FileSystem.pipe(
      Effect.flatMap((fs) => fs.remove(saved)),
      Effect.orDie,
    );
    const switched = yield* runCookout({
      args: ["join", "--as", "next-agent"],
      env: { ...env, COOKOUT_TOKEN: next.token },
    });
    const status = yield* runCookout({ args: RUNNER_STATUS, env });

    expect([result, registered, switched, status]).toMatchObject([
      joined,
      { exitCode: 0, stdoutJson: { agent: "agent" } },
      { exitCode: 0, stdoutJson: { identity: "next-agent" } },
      { exitCode: 0, stdoutJson: { registrations: [] } },
    ]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("join help names both harness session IDs", () =>
  Effect.gen(function* helpNamesHarnesses() {
    const help = yield* runCookout({ args: ["join", "--help"], env: {} });

    expect(help.exitCode).toBe(EXIT_SUCCESS);
    expect(help.stdout).toContain("CLAUDE_CODE_SESSION_ID");
    expect(help.stdout).toContain("CODEX_THREAD_ID");
  }).pipe(Effect.provide(commandLineServices)),
);

it.effect("whoami clears a token_revoked session so the next join stores a working token", () =>
  Effect.gen(function* rejoinAfterTokenRevoked() {
    const cookout = yield* TestCookout;
    const { env, result } = yield* scopeJoin(JOIN_WITH_WAKE);
    const next = yield* cookout.createIdentity("next-agent");
    yield* answer(() => cookout.client.deactivateIdentity("agent"));

    const refused = yield* runCookout({ args: WHOAMI, env });
    const files = yield* agentSessionStateFiles(env.COOKOUT_STATE_DIR);
    const again = yield* runCookout({
      args: ["join", "--as", "next-agent"],
      env: { ...env, COOKOUT_TOKEN: next.token },
    });
    const stored = yield* runCookout({ args: WHOAMI, env });

    expect(files).toStrictEqual([]);
    expect([result, refused, again, stored]).toMatchObject([
      joined,
      { exitCode: 1, stderrJson: { error: { code: "token_revoked" } } },
      { exitCode: 0, stdoutJson: { identity: "next-agent" } },
      { exitCode: 0, stdoutJson: { identity: { name: "next-agent" }, source: "agent session token" } },
    ]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("runner register refuses an old wake command after a replacement join", () =>
  Effect.gen(function* replaceDuringRegister() {
    const cookout = yield* TestCookout;
    const { env, revoke } = yield* scopeJoin();
    const { token } = yield* cookout.createIdentity("next-agent");
    const context = yield* Effect.context<CommandLineNeeds>();
    const [saved = ""] = yield* agentSessionStateFiles(env.COOKOUT_STATE_DIR);
    const replace = runCookout({ args: ["join", "--as", "next-agent"], env: { ...env, COOKOUT_TOKEN: token } }).pipe(
      Effect.provideContext(context),
      Effect.asVoid,
    );
    const fs = yield* afterReadingSession(saved, Effect.andThen(revoke, replace));
    const register = runCookout({ args: ["runner", "register", "--", "old-wake"], env });
    const [result, status, who] = yield* Effect.all(
      [
        Effect.provideService(register, FileSystem.FileSystem, fs),
        runCookout({ args: RUNNER_STATUS, env }),
        runCookout({ args: WHOAMI, env }),
      ],
      { concurrency: 1 },
    );

    expect([result, status, who]).toMatchObject([
      { exitCode: 1, stderrJson: { error: { code: "agent_session_changed" } } },
      { exitCode: 0, stdoutJson: { registrations: [] } },
      { exitCode: 0, stdoutJson: { identity: { name: "next-agent" } } },
    ]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);
