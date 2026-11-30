import { onTestFinished, vi } from "vitest";
import { openAt } from "./render.tsx";
import { stillReading } from "./reading-defaults.ts";

type Opening = Parameters<typeof openAt>[number];

const ONE_MILLISECOND = 1;
const PAST_SHIKIS_TIME_LIMIT = 501;
const SHIKIS_LINE_TOKENIZER = "_tokenizeString";
const FIRST_CHECK_OF_THE_TIME_LIMIT = 2;
const ONE_READ = 1;

export function clockStopped(): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

export function clockTickingOnEveryRead(): void {
  let now = globalThis.Date.now();
  const reads = vi.spyOn(globalThis.Date, "now").mockImplementation(() => {
    now += ONE_MILLISECOND;
    return now;
  });
  onTestFinished(() => {
    reads.mockRestore();
  });
}

export function clockStallingInTheFirstLineTokenized(): void {
  const now = globalThis.Date.now();
  let tokenizerReads = 0;
  const reads = vi.spyOn(globalThis.Date, "now").mockImplementation(() => {
    if (String(new Error("clock read").stack).includes(SHIKIS_LINE_TOKENIZER)) {
      tokenizerReads += ONE_READ;
    }
    if (tokenizerReads < FIRST_CHECK_OF_THE_TIME_LIMIT) {
      return now;
    }
    return now + PAST_SHIKIS_TIME_LIMIT;
  });
  onTestFinished(() => {
    reads.mockRestore();
  });
}

export function clockStoppedAt(moment: string): void {
  clockStopped();
  vi.setSystemTime(moment);
}

export function openWithClockStopped(opening: Opening): () => void {
  clockStopped();
  return openAt({ reading: stillReading(), ...opening });
}
