import { Array as Arr, Duration, Effect, FileSystem, Option, Path, Predicate, String as Str } from "effect";
import type {
  BoardAgent,
  CommandLineNeeds,
  FakeWakeSettings,
  StartedRunner,
  TestCookout,
  WakeBoard,
} from "../../../testing/server.ts";
import {
  answer,
  boardAgent,
  commandLineServices,
  eventsOfKind,
  fakeWakeCommand,
  joinWaking,
  mention,
  missedWatchServices,
  repliesTo,
  runCookout,
  startRunner,
  testCookout,
  untilRunnerEvents,
  wakeBoard,
} from "../../../testing/server.ts";
import { expect, it } from "@effect/vitest";
import type { MessageId } from "../../../messages/index.ts";
import type { Scope } from "effect";
import { TestClock } from "effect/testing";

type Needs = CommandLineNeeds | TestCookout | Scope.Scope;

const EXIT_SUCCESS = 0;
const ONE_RUN = 1;
const TWO_LINES = 2;
const THREE_LINES = 3;
const PAUSE_MILLIS = 5;
const REREAD_SECONDS = 5;
const STATE = ".json";
const REGISTRATION = ".registration.json";
const SOME_CODE: unknown = expect.any(String);
const BOARD_URL = /"url": "(?<board>[^"]+)"/u;

function whileTheClockMoves<Value>(effect: Effect.Effect<Value>): Effect.Effect<Value> {
  const pause = TestClock.withLive(Effect.sleep(Duration.millis(PAUSE_MILLIS)));
  const step = Effect.andThen(TestClock.adjust(Duration.seconds(REREAD_SECONDS)), pause);
  return Effect.raceFirst(effect, Effect.andThen(Effect.forever(step), Effect.never));
}

function logIn(on: WakeBoard): Effect.Effect<string, never, Path.Path> {
  return Effect.map(Path.Path, (path) => path.join(on.folder, "wake.log"));
}

function register(joined: BoardAgent, settings: FakeWakeSettings): Effect.Effect<void, never, Needs> {
  return Effect.gen(function* registerWakeCommand() {
    const wake = yield* fakeWakeCommand(settings);
    const result = yield* runCookout({ args: ["runner", "register", "--", ...wake], env: joined.env });

    expect(result).toMatchObject({ exitCode: EXIT_SUCCESS });
  });
}

function statusOf(on: WakeBoard, args: readonly string[] = []): ReturnType<typeof runCookout> {
  return runCookout({ args: ["runner", "status", ...args], env: { COOKOUT_STATE_DIR: on.folder } });
}

function agentSessionsIn(on: WakeBoard): Effect.Effect<string, never, Path.Path> {
  return Effect.map(Path.Path, (path) => path.join(on.folder, "agent-sessions"));
}

function namesIn(on: WakeBoard): Effect.Effect<readonly string[], never, Needs> {
  return Effect.gen(function* listAgentSessions() {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* agentSessionsIn(on);
    return yield* Effect.orDie(fs.readDirectory(folder));
  });
}

interface Joined {
  readonly cormac: BoardAgent;
  readonly registration: string;
  readonly waiting: MessageId;
}

function cormacJoinedAndMentioned(on: WakeBoard): Effect.Effect<Joined, never, Needs> {
  return Effect.gen(function* joinAndMention() {
    const path = yield* Path.Path;
    const before = yield* namesIn(on);
    const cormac = yield* boardAgent({ board: on, name: "cormac" });
    yield* runCookout({ args: ["join", "--as", "cormac"], env: cormac.env });
    const after = yield* namesIn(on);
    const state = Option.getOrElse(Arr.findFirst(Arr.difference(after, before), Str.endsWith(STATE)), () => "");
    const folder = yield* agentSessionsIn(on);
    const waiting = yield* mention({ ada: on.ada, text: "@cormac are you there?" });
    return { cormac, registration: path.join(folder, Str.replace(STATE, REGISTRATION)(state)), waiting };
  });
}

function registrationFileOf(on: WakeBoard): Effect.Effect<string, never, Needs> {
  return Effect.gen(function* findRegistration() {
    const path = yield* Path.Path;
    const folder = yield* agentSessionsIn(on);
    const names = yield* namesIn(on);
    const found = Arr.findFirst(names, Str.endsWith(REGISTRATION));
    return path.join(
      folder,
      Option.getOrElse(found, () => ""),
    );
  });
}

function isSkipped(line: unknown): boolean {
  return Predicate.hasProperty(line, "skipped");
}

it.effect("a registration the folder watch misses is picked up by the runner's re-read and caught up", () =>
  Effect.gen(function* missedRegistration() {
    const on = yield* wakeBoard;
    const log = yield* logIn(on);
    yield* joinWaking({ name: "brigid", on, settings: { ack: true, log } });
    const runner = yield* startRunner({ COOKOUT_STATE_DIR: on.folder });
    const { cormac, waiting } = yield* cormacJoinedAndMentioned(on);
    yield* register(cormac, { ack: true, log, reply: "caught up" });
    const lines = yield* whileTheClockMoves(runner.stdoutLines(ONE_RUN));
    const replies = yield* repliesTo({ ada: on.ada, id: waiting });

    expect(lines).toStrictEqual([{ agent: "cormac", exitCode: 0, messages: [waiting], type: "wake-run" }]);
    expect(replies).toStrictEqual(["cormac: caught up"]);
  }).pipe(Effect.provide([testCookout(), missedWatchServices])),
);

it.effect("a registration removed while the folder watch misses it stops the runner waking that agent", () =>
  Effect.gen(function* missedUnregistration() {
    const on = yield* wakeBoard;
    yield* joinWaking({ name: "brigid", on, settings: { log: "unused.log" } });
    yield* joinWaking({ name: "cormac", on, settings: { log: "unused.log" } });
    const runner = yield* startRunner({ COOKOUT_STATE_DIR: on.folder });
    const result = yield* runCookout({
      args: ["runner", "unregister", "cormac"],
      env: { COOKOUT_STATE_DIR: on.folder },
    });
    const errors = yield* whileTheClockMoves(runner.stderrLines(TWO_LINES));

    expect(result).toMatchObject({ exitCode: EXIT_SUCCESS });
    expect(Arr.drop(errors, ONE_RUN)).toStrictEqual([{ agent: "cormac", unregistered: true }]);
  }).pipe(Effect.provide([testCookout(), missedWatchServices])),
);

it.effect("a running runner drops a revoked token's registration while another agent stays connected", () =>
  Effect.gen(function* dropRevokedRegistration() {
    const on = yield* wakeBoard;
    yield* joinWaking({ name: "brigid", on, settings: { log: "unused.log" } });
    yield* joinWaking({ name: "cormac", on, settings: { log: "unused.log" } });
    yield* answer(() => on.ada.client.deactivateIdentity("cormac"));
    yield* startRunner({ COOKOUT_STATE_DIR: on.folder });
    const events = yield* untilRunnerEvents({ agent: "cormac", on, type: "refusal" });
    const status = yield* statusOf(on, ["--json"]);

    expect(eventsOfKind({ agent: "cormac", type: "refusal" })(events)).toMatchObject([
      { dropped: true, error: { code: "token_revoked" } },
    ]);
    expect(status).toMatchObject({ stdoutJson: { registrations: [{ agent: "brigid", state: "connected" }] } });
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

interface HalfWritten {
  readonly joined: Joined;
  readonly log: string;
  readonly on: WakeBoard;
  readonly runner: StartedRunner;
}

function runnerBesideHalfWritten(): Effect.Effect<HalfWritten, never, Needs> {
  return Effect.gen(function* startBesideHalfWritten() {
    const fs = yield* FileSystem.FileSystem;
    const on = yield* wakeBoard;
    const log = yield* logIn(on);
    yield* joinWaking({ name: "brigid", on, settings: { ack: true, log, reply: "still here" } });
    const joined = yield* cormacJoinedAndMentioned(on);
    yield* Effect.orDie(fs.writeFileString(joined.registration, '{"agent":"cormac"'));
    const runner = yield* startRunner({ COOKOUT_STATE_DIR: on.folder });
    return { joined, log, on, runner };
  });
}

it.effect("a half-written registration is skipped with one line, and the other agents are still woken", () =>
  Effect.gen(function* halfWrittenSkipped() {
    const { joined, on, runner } = yield* runnerBesideHalfWritten();
    const asked = yield* mention({ ada: on.ada, text: "@brigid still there?" });
    const lines = yield* runner.stdoutLines(ONE_RUN);
    const status = yield* statusOf(on, ["--json"]);

    expect(runner.firstStderr).toMatchObject({
      error: { code: "agent_session_state_damaged" },
      skipped: joined.registration,
    });
    expect(lines).toStrictEqual([{ agent: "brigid", exitCode: 0, messages: [asked], type: "wake-run" }]);
    expect(status).toMatchObject({
      exitCode: EXIT_SUCCESS,
      stdoutJson: { registrations: [{ agent: "brigid", state: "connected" }] },
    });
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

it.effect("a half-written registration is picked up once it is whole, and said skipped only once", () =>
  Effect.gen(function* halfWrittenWhole() {
    const { joined, log, on, runner } = yield* runnerBesideHalfWritten();
    yield* register(joined.cormac, { ack: true, log, reply: "whole now" });
    const lines = yield* runner.stdoutLines(ONE_RUN);
    const errors = yield* runner.stderrLines(THREE_LINES);
    const replies = yield* repliesTo({ ada: on.ada, id: joined.waiting });

    expect(lines).toStrictEqual([{ agent: "cormac", exitCode: 0, messages: [joined.waiting], type: "wake-run" }]);
    expect(Arr.filter(errors, isSkipped)).toHaveLength(ONE_RUN);
    expect(replies).toStrictEqual(["cormac: whole now"]);
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);

function brigidOnAnotherPath(on: WakeBoard): Effect.Effect<void, never, Needs> {
  return Effect.gen(function* moveBrigid() {
    const fs = yield* FileSystem.FileSystem;
    yield* joinWaking({ name: "brigid", on, settings: { log: "unused.log" } });
    const file = yield* registrationFileOf(on);
    const text = yield* Effect.orDie(fs.readFileString(file));
    yield* Effect.orDie(fs.writeFileString(file, Str.replace(BOARD_URL, '"url": "$<board>/nowhere"')(text)));
  });
}

it.effect("runner status shows a registration the running runner stopped waking on a refusal as not-connected", () =>
  Effect.gen(function* stoppedOnRefusal() {
    const on = yield* wakeBoard;
    yield* brigidOnAnotherPath(on);
    yield* joinWaking({ name: "cormac", on, settings: { log: "unused.log" } });
    yield* startRunner({ COOKOUT_STATE_DIR: on.folder });
    yield* untilRunnerEvents({ agent: "brigid", on, type: "refusal" });
    const json = yield* statusOf(on, ["--json"]);
    const text = yield* statusOf(on);

    expect(json).toMatchObject({
      stdoutJson: {
        registrations: [
          { agent: "brigid", error: { code: SOME_CODE }, state: "not-connected" },
          { agent: "cormac", state: "connected" },
        ],
      },
    });
    expect(text.stdout).toContain("brigid  not connected");
  }).pipe(Effect.provide([testCookout(), commandLineServices])),
);
