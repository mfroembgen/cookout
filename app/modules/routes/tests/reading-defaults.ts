import type { Clock } from "../../format/index.ts";
import type { Reading } from "../../unread/index.ts";
import { browserClock } from "../../format/index.ts";
import { createPageFocus } from "../../page-focus/index.ts";
import { createReading } from "../../unread/index.ts";
import { handClock } from "./hand-clock.ts";
import { handFocus } from "../../testing/web.ts";

const AT_ONCE = 0;

const timeOnScreenAtOnce: Clock = {
  after: (_millis, listener) => browserClock.after(AT_ONCE, listener),
};

function stillReading(): Reading {
  return createReading({ clock: handClock().clock, page: createPageFocus(handFocus().adapter) });
}

function readingFor(reading: Reading | undefined): Reading {
  return reading ?? createReading({ clock: timeOnScreenAtOnce, page: createPageFocus(handFocus().adapter) });
}

export { readingFor, stillReading };
