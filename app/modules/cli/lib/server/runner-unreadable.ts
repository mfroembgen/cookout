import { Array as Arr, Effect, Ref } from "effect";
import { printErrorLine } from "./output.ts";

interface UnreadableReport {
  readonly report: (unreadable: readonly string[]) => Effect.Effect<void>;
}

function skippedLine(file: string): Effect.Effect<void> {
  return printErrorLine({
    error: {
      code: "agent_session_state_damaged",
      message: `${file} isn't a whole registration, so the runner skips it until it is.`,
    },
    skipped: file,
  });
}

const unreadableReport: Effect.Effect<UnreadableReport> = Effect.gen(function* reportEachOnce() {
  const said = yield* Ref.make<readonly string[]>([]);
  function report(unreadable: readonly string[]): Effect.Effect<void> {
    return Effect.flatMap(Ref.getAndSet(said, unreadable), (before) => {
      const fresh = Arr.filter(unreadable, (file) => !Arr.contains(before, file));
      return Effect.forEach(fresh, skippedLine, { concurrency: 1, discard: true });
    });
  }
  return { report };
});

export { type UnreadableReport, unreadableReport };
