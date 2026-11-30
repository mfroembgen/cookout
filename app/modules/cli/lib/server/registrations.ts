import type { AgentSessionStateFailure, AgentSessionStateFile, AgentSessionStateNeeds } from "./agent-session-state.ts";
import { Array as Arr, Effect, FileSystem, Function, Option, Path, Predicate, Schema, String as Str } from "effect";
import type { CallFailure, ClientWithAgentSessionState } from "./adapters/sdk.ts";
import type { HarnessSession, HarnessSessionId } from "../../../config/index.ts";
import { REGISTRATION_SUFFIX, filesBeside } from "./agent-session-state.ts";
import { identityNamePattern, isIdentityName } from "../../../identities/index.ts";
import { joinPlace, toFailure } from "./adapters/sdk.ts";
import type { Token } from "../../../identities/index.ts";
import { baseUrlOf } from "../../../http/client.ts";
import { createCookoutClient } from "../../../sdk/index.ts";
import { notJoined } from "./adapters/call-failure.ts";
import { pathVariable } from "../../../config/server.ts";

const SESSION_ID_PLACEHOLDER = "{session-id}";
const DROPPED_SUFFIX = ".dropped.json";
const PRETTY = 2;
const NOTHING = {};

const noWakeCommand: CallFailure = {
  code: "usage",
  message: `Give the wake command after --, such as: cookout runner register -- claude -p --resume ${SESSION_ID_PLACEHOLDER}`,
};

const RegistrationSchema = Schema.Struct({
  agent: Schema.String.check(Schema.isPattern(identityNamePattern).abort()).pipe(Schema.refine(isIdentityName)),
  directory: Schema.String,
  harness: Schema.String,
  path: Schema.String,
  sessionId: Schema.optionalKey(Schema.String),
  url: Schema.String,
  wakeCommand: Schema.NonEmptyArray(Schema.String),
});

type Registration = typeof RegistrationSchema.Type;

interface RegisteredSession {
  readonly file: AgentSessionStateFile;
  readonly registration: Registration;
}

interface Wake {
  readonly command: Arr.NonEmptyReadonlyArray<string>;
}

interface Registering {
  readonly file: AgentSessionStateFile;
  readonly place: HarnessSession;
  readonly wake: Wake;
}

interface Filling {
  readonly agent: Registration["agent"];
  readonly harness: string;
  readonly sessionId: HarnessSessionId;
  readonly url: string;
  readonly wake: Wake;
}

const encodeRegistration = Schema.encodeEffect(Schema.fromJsonString(RegistrationSchema, { space: PRETTY }));

function registrationFor({
  agent,
  harness,
  sessionId,
  url,
  wake,
}: Filling): Effect.Effect<Registration, never, Path.Path> {
  return Effect.gen(function* makeRegistration() {
    const path = yield* Path.Path;
    const found = yield* Effect.orDie(pathVariable);
    const wakeCommand = Arr.map(wake.command, Str.replaceAll(SESSION_ID_PLACEHOLDER, sessionId));
    return { agent, directory: path.resolve("."), harness, path: found, sessionId, url, wakeCommand };
  });
}

interface JoinedForWake extends Omit<Filling, "wake"> {
  readonly token: Token;
}

const sessionChanged: CallFailure = {
  code: "agent_session_changed",
  message: "The agent session changed. Run `cookout runner register` again for the current session.",
};

function joinedForWake({
  file,
  place,
}: Pick<Registering, "file" | "place">): Effect.Effect<JoinedForWake, CallFailure> {
  return Effect.gen(function* findJoinedAgent() {
    const stored = yield* file.read;
    const { harness, sessionId } = place;
    if (Option.isNone(stored) || !Predicate.isString(harness) || !Predicate.isString(sessionId)) {
      return yield* Effect.fail(notJoined);
    }
    const { agentSessionToken: token, identity: agent, url } = stored.value;
    return { agent, harness, sessionId, token, url };
  });
}

function register({
  file,
  place,
  wake,
}: Registering): Effect.Effect<Registration, CallFailure, AgentSessionStateNeeds> {
  return Effect.gen(function* registerJoinedSession() {
    const joined = yield* joinedForWake({ file, place });
    const registration = yield* registrationFor({ ...joined, wake });
    const text = yield* Effect.orDie(encodeRegistration(registration));
    const current = yield* file.read;
    if (Option.isNone(current) || current.value.agentSessionToken !== joined.token) {
      return yield* Effect.fail(sessionChanged);
    }
    yield* file.beside(REGISTRATION_SUFFIX).write(text);
    yield* file.beside(DROPPED_SUFFIX).remove;
    return registration;
  });
}

function wakeOf(words: readonly string[]): Effect.Effect<Wake, CallFailure> {
  if (!Arr.isReadonlyArrayNonEmpty(words)) {
    return Effect.fail(noWakeCommand);
  }
  return Effect.succeed({ command: words });
}

function registerHere(words: readonly string[]): Effect.Effect<Registration, CallFailure, AgentSessionStateNeeds> {
  return Effect.flatMap(wakeOf(words), (wake) =>
    Effect.flatMap(joinPlace, ({ file, place }) =>
      Option.match(file, {
        onNone: () => Effect.fail(notJoined),
        onSome: (found) => register({ file: found, place, wake }),
      }),
    ),
  );
}

function notRegistered(agent: string): CallFailure {
  return {
    code: "not_registered",
    message: `No session is registered to wake ${agent}. \`cookout runner status\` lists the registered agents.`,
  };
}

function opened({ file, registration }: RegisteredSession): Effect.Effect<ClientWithAgentSessionState, CallFailure> {
  return Effect.gen(function* openAsAgent() {
    const stored = yield* file.read;
    if (Option.isNone(stored)) {
      return yield* Effect.fail({
        ...notJoined,
        message: `${registration.agent}'s session has left: join again with --wake to register it again.`,
      });
    }
    const state = stored.value;
    const connection = {
      harness: registration.harness,
      token: state.agentSessionToken,
      url: baseUrlOf(registration.url),
    };
    const client = yield* Effect.try({
      catch: toFailure,
      try: () => createCookoutClient({ ...connection, env: NOTHING }),
    });
    return { client, connection, joined: Option.some({ file, state }), source: "agent session token" as const };
  });
}

function latestRegistration({ file, registration }: RegisteredSession): Effect.Effect<Registration> {
  const read = Effect.orElseSucceed(file.beside(REGISTRATION_SUFFIX).read(RegistrationSchema), Option.none);
  return Effect.map(read, Option.getOrElse(Function.constant(registration)));
}

interface RegistrationsFound {
  readonly registered: readonly RegisteredSession[];
  readonly unreadable: readonly string[];
}

function stillThere(file: string): Effect.Effect<boolean, never, FileSystem.FileSystem> {
  return Effect.flatMap(FileSystem.FileSystem, (fs) => Effect.orElseSucceed(fs.exists(file), Function.constFalse));
}

const registrationsFound: Effect.Effect<RegistrationsFound, AgentSessionStateFailure, AgentSessionStateNeeds> =
  Effect.gen(function* findRegistrations() {
    const [found, unreadable] = yield* filesBeside({ schema: RegistrationSchema, suffix: REGISTRATION_SUFFIX });
    const left = yield* Effect.filter(unreadable, stillThere, { concurrency: 1 });
    return { registered: Arr.map(found, ({ file, value }) => ({ file, registration: value })), unreadable: left };
  });

const registeredSessions: Effect.Effect<
  readonly RegisteredSession[],
  AgentSessionStateFailure,
  AgentSessionStateNeeds
> = Effect.map(registrationsFound, ({ registered }) => registered);

function unregister(
  agent: string,
): Effect.Effect<{ readonly unregistered: string }, CallFailure, AgentSessionStateNeeds> {
  return Effect.gen(function* unregisterAgent() {
    const registered = yield* registeredSessions;
    const found = Arr.filter(registered, ({ registration }) => registration.agent === agent);
    if (!Arr.isReadonlyArrayNonEmpty(found)) {
      return yield* Effect.fail(notRegistered(agent));
    }
    yield* Effect.forEach(found, ({ file }) => file.forgetRegistration, { concurrency: 1, discard: true });
    return { unregistered: agent };
  });
}

export {
  DROPPED_SUFFIX,
  SESSION_ID_PLACEHOLDER,
  latestRegistration,
  opened,
  register,
  registerHere,
  registeredSessions,
  registrationsFound,
  unregister,
  wakeOf,
};
export { REGISTRATION_SUFFIX } from "./agent-session-state.ts";
export type { RegisteredSession, Registration, Wake };
