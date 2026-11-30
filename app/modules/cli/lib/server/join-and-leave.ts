import type { AgentSessionResponse, JoinRequest, LeaveResponse } from "../../../agent-sessions/index.ts";
import type { AgentSessionState, AgentSessionStateFile, AgentSessionStateNeeds } from "./agent-session-state.ts";
import { Array as Arr, Console, Effect, Function, Option } from "effect";
import type { CallFailure, ClientWithAgentSessionState, CredentialSource, JoinPlace } from "./adapters/sdk.ts";
import type { Registration, Wake } from "./registrations.ts";
import { answered, refused } from "./output.ts";
import { callClient, joinPlace, withClient } from "./adapters/sdk.ts";
import { joinByBrowser, joinByCode } from "./agent-join.ts";
import { register, wakeOf } from "./registrations.ts";
import type { CommandFailed } from "./output.ts";
import type { IdentityName } from "../../../identities/index.ts";
import { isAgentSessionEnded } from "./adapters/ended.ts";

interface JoinFlags {
  readonly as: IdentityName;
  readonly displayName: Option.Option<string>;
  readonly force: boolean;
  readonly idleExpiry: Option.Option<string>;
  readonly sessionUrl: Option.Option<string>;
}

interface WakeAsk {
  readonly asked: boolean;
  readonly command: readonly string[];
}

interface JoinOptions extends Omit<JoinFlags, "as"> {
  readonly as: Option.Option<IdentityName>;
  readonly code: Option.Option<string>;
  readonly wake: WakeAsk;
}

interface Issued {
  readonly issued: AgentSessionResponse;
  readonly source: CredentialSource;
}

interface Joining {
  readonly command: string;
  readonly issue: (at: JoinPlace) => Effect.Effect<Issued, CallFailure, AgentSessionStateNeeds>;
}

interface JoinAnswer extends Omit<AgentSessionResponse, "agentSessionToken"> {
  readonly registration?: Registration;
  readonly source: CredentialSource;
}

const NOTHING = {};
const asMissing: CallFailure = {
  code: "usage",
  message: "`cookout join` needs --as <name>: an agent you own, or the token's own agent.",
};

const codeWithAs: CallFailure = {
  code: "usage",
  message: "`cookout join --code` joins the one agent the code was made for: leave out --as.",
};

function noHarness(command: string): CallFailure {
  return {
    code: "harness_missing",
    message:
      "No harness runs this process, so there is no harness session to join in. Run " +
      `\`${command} --print-env\` and run the \`export COOKOUT_SESSION=...\` line it prints instead.`,
  };
}

function noSessionId(harness: string, command: string): CallFailure {
  return {
    code: "harness_session_missing",
    message:
      `${harness} gives no session ID to key a join by. Run \`${command} --print-env\` and run ` +
      "the `export COOKOUT_SESSION=...` line it prints instead.",
  };
}

function alreadyJoined(identity: IdentityName): CallFailure {
  return {
    code: "already_joined",
    message:
      `This harness session has already joined as ${identity}. Run \`cookout leave\` first, or ` +
      "`cookout join --as <name> --print-env` to act as another agent from one subagent or script.",
  };
}

const codeWithDisplayName: CallFailure = {
  code: "usage",
  message:
    "`cookout join --code` joins an agent that already exists: leave out --display-name, and set one with " +
    "`cookout identity display-name <name> <display name>`.",
};

const displayNameRefusals: ReadonlySet<string> = new Set(["display_name_on_existing_agent", "display_name_required"]);

function asUsage(failure: CallFailure): CallFailure {
  if (displayNameRefusals.has(failure.code)) {
    return { code: "usage", message: failure.message };
  }
  return failure;
}

function naming(displayName: Option.Option<string>): Pick<JoinRequest, "displayName" | "requireDisplayName"> {
  return Option.match(displayName, {
    onNone: () => ({ requireDisplayName: true }),
    onSome: (name) => ({ displayName: name }),
  });
}

function joinRequest({ as, displayName, force, idleExpiry, sessionUrl }: JoinFlags): JoinRequest {
  const watched = Option.match(sessionUrl, { onNone: () => NOTHING, onSome: (url) => ({ sessionUrl: url }) });
  const named = { as, ...naming(displayName), ...watched };
  const asked = Option.match(idleExpiry, {
    onNone: () => named,
    onSome: (expiry) => ({ ...named, idleExpiry: expiry }),
  });
  if (force) {
    return { ...asked, force };
  }
  return asked;
}

function issueWithCredential(
  flags: JoinFlags,
  { withJoinClient }: JoinPlace,
): Effect.Effect<Issued, CallFailure, AgentSessionStateNeeds> {
  return withJoinClient((opened) =>
    Effect.map(callClient((client) => client.join(joinRequest(flags)))(opened), (issued) => ({
      issued,
      source: opened.source,
    })),
  ).pipe(Effect.mapError(asUsage));
}

function issue(flags: JoinFlags, at: JoinPlace): Effect.Effect<Issued, CallFailure, AgentSessionStateNeeds> {
  const byBrowser = Effect.map(
    joinByBrowser({ as: flags.as, idleExpiry: flags.idleExpiry, sessionUrl: flags.sessionUrl, url: at.url }),
    (issued) => ({ issued, source: "agent-join-request" as const }),
  );
  return issueWithCredential(flags, at).pipe(
    Effect.catchIf((failure) => failure.code === "login_missing", Function.constant(byBrowser)),
  );
}

function joinedBy(source: CredentialSource): Pick<AgentSessionState, "joinedBy"> {
  if (source === "agent-join-request") {
    return { joinedBy: source };
  }
  return NOTHING;
}

function issueAndKeep(
  joining: Joining,
  at: JoinPlace,
  file: AgentSessionStateFile,
): Effect.Effect<JoinAnswer, CallFailure, AgentSessionStateNeeds> {
  return Effect.gen(function* joinAs() {
    const stored = yield* file.read;
    if (Option.isSome(stored) && (yield* at.storedSessionLives(stored.value))) {
      return yield* Effect.fail(alreadyJoined(stored.value.identity));
    }
    const {
      issued: { agentSessionToken, ...answer },
      source,
    } = yield* joining.issue(at);
    yield* Option.match(stored, {
      onNone: () => file.forgetRegistration,
      onSome: (state) => file.forget(state.agentSessionToken),
    });
    yield* file.write({ ...answer, agentSessionToken, ...joinedBy(source), url: at.url });
    return { ...answer, source };
  });
}

const wakeUsage: CallFailure = {
  code: "usage",
  message:
    "Give a wake command only with --wake, after --: cookout join --as <name> --wake -- " +
    "<wake command…>. --print-env keeps nothing to register.",
};

function nothingAsked({ asked, command }: WakeAsk): boolean {
  return !asked && Arr.isReadonlyArrayEmpty(command);
}

function wakeCommandOf(ask: WakeAsk): Effect.Effect<Option.Option<Wake>, CallFailure> {
  const { asked, command } = ask;
  if (nothingAsked(ask)) {
    return Effect.succeedNone;
  }
  if (asked && Arr.isReadonlyArrayNonEmpty(command)) {
    return Effect.asSome(wakeOf(command));
  }
  return Effect.fail(wakeUsage);
}

function joinIn(
  at: JoinPlace,
  joining: Joining,
  wake: Option.Option<Wake>,
): Effect.Effect<JoinAnswer, CallFailure, AgentSessionStateNeeds> {
  const { file, place } = at;
  const { harness = "" } = place;
  if (harness === "") {
    return Effect.fail(noHarness(joining.command));
  }
  if (Option.isNone(file)) {
    return Effect.fail(noSessionId(harness, joining.command));
  }
  const session = file.value;
  return Effect.gen(function* joinAndKeepRegistration() {
    const answer = yield* issueAndKeep(joining, at, session);
    if (Option.isNone(wake)) {
      return answer;
    }
    const registration = yield* register({ file: session, place, wake: wake.value });
    return { ...answer, registration };
  });
}

function byCode(code: string, { idleExpiry, sessionUrl }: Pick<JoinFlags, "idleExpiry" | "sessionUrl">): Joining {
  return {
    command: "cookout join --code <code>",
    issue: ({ url }) =>
      Effect.map(joinByCode({ code, idleExpiry, sessionUrl, url }), (issued) => ({
        issued,
        source: "join-code" as const,
      })),
  };
}

function joiningByCode(code: string, { as, ...flags }: Omit<JoinOptions, "code">): Effect.Effect<Joining, CallFailure> {
  if (Option.isSome(flags.displayName)) {
    return Effect.fail(codeWithDisplayName);
  }
  return Option.match(as, {
    onNone: () => Effect.succeed(byCode(code, flags)),
    onSome: () => Effect.fail(codeWithAs),
  });
}

function joiningOf({ as, code, ...flags }: JoinOptions): Effect.Effect<Joining, CallFailure> {
  if (Option.isSome(code)) {
    return joiningByCode(code.value, { as, ...flags });
  }
  if (Option.isNone(as)) {
    return Effect.fail(asMissing);
  }
  return Effect.succeed({
    command: `cookout join --as ${as.value}`,
    issue: (at) => issue({ as: as.value, ...flags }, at),
  });
}

function leaveAndForget(opened: ClientWithAgentSessionState): Effect.Effect<LeaveResponse, CallFailure> {
  const left = callClient((client) => client.leave())(opened);
  if (Option.isNone(opened.joined)) {
    return left;
  }
  const { file, state } = opened.joined.value;
  return left.pipe(
    Effect.catchIf(isAgentSessionEnded, () => Effect.succeed<LeaveResponse>({ revoked: true })),
    Effect.tap(() => file.forget(state.agentSessionToken)),
  );
}

function join(options: JoinOptions): Effect.Effect<JoinAnswer, CallFailure, AgentSessionStateNeeds> {
  return Effect.gen(function* joinAndRegister() {
    const wake = yield* wakeCommandOf(options.wake);
    const joining = yield* joiningOf(options);
    const place = yield* joinPlace;
    return yield* joinIn(place, joining, wake);
  });
}

function joinForEnvironment(options: JoinOptions): Effect.Effect<Issued, CallFailure, AgentSessionStateNeeds> {
  return Effect.flatMap(joiningOf(options), (joining) => Effect.flatMap(joinPlace, joining.issue));
}

function printExport({ issued: { agentSessionToken } }: Issued): Effect.Effect<void> {
  return Console.log(`export COOKOUT_SESSION=${agentSessionToken}`);
}

function joinCommandRun({
  printEnv,
  ...options
}: JoinOptions & { readonly printEnv: boolean }): Effect.Effect<void, CommandFailed, AgentSessionStateNeeds> {
  if (printEnv) {
    const forEnvironment = Effect.andThen(
      Effect.filterOrFail(wakeCommandOf(options.wake), Option.isNone, () => wakeUsage),
      joinForEnvironment(options),
    );
    return Effect.matchEffect(forEnvironment, { onFailure: refused, onSuccess: printExport });
  }
  return answered(join(options));
}

const leave: Effect.Effect<LeaveResponse, CallFailure, AgentSessionStateNeeds> = withClient(leaveAndForget);

export { joinCommandRun, leave };
