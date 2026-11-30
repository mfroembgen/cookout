import type { BinNeeds, BinResult, CookoutUnderTestService, CreatedIdentity } from "../../server.ts";
import { CookoutUnderTest, cookoutUnderTest, freshStateFolder } from "../../server.ts";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { FileSystem } from "effect";
import { NodeServices } from "@effect/platform-node";

type Needs = BinNeeds | FileSystem.FileSystem;

const EXIT_FAILURE = 1;
const joined = { exitCode: 0, stderr: "" };

function joinInItsOwnProcess(
  cookout: CookoutUnderTestService,
  { identity, token }: CreatedIdentity,
): Effect.Effect<BinResult, never, Needs> {
  return Effect.flatMap(freshStateFolder, (stateFolder) =>
    cookout.runCookout({ args: ["join", "--as", identity.name], harnessSession: stateFolder, stateFolder, token }),
  );
}

it.live("two agents each join through the cookout bin, and a second join on one of them is refused with 409", () =>
  Effect.gen(function* twoAgentsJoin() {
    const cookout = yield* CookoutUnderTest;
    const [first, second] = yield* Effect.all([cookout.createAgent("agent-1"), cookout.createAgent("agent-2")], {
      concurrency: 1,
    });
    const firstJoin = yield* joinInItsOwnProcess(cookout, first);
    const secondJoin = yield* joinInItsOwnProcess(cookout, second);
    const again = yield* joinInItsOwnProcess(cookout, first);

    expect([first.identity.kind, second.identity.kind]).toStrictEqual(["agent", "agent"]);
    expect([firstJoin, secondJoin]).toMatchObject([
      { ...joined, stdoutJson: { identity: first.identity.name, source: "COOKOUT_TOKEN" } },
      { ...joined, stdoutJson: { identity: second.identity.name, source: "COOKOUT_TOKEN" } },
    ]);
    expect(`${firstJoin.stdout}${secondJoin.stdout}`).not.toContain("agentSessionToken");
    expect(again).toMatchObject({
      exitCode: EXIT_FAILURE,
      stderrJson: { error: { code: "agent_session_live", status: 409 } },
      stdout: "",
    });
  }).pipe(Effect.provide([cookoutUnderTest, NodeServices.layer])),
);
