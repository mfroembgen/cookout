import type { Outcome } from "./tools.ts";

interface Asked {
  readonly before: string;
  readonly event: string;
  readonly hasCommit: (ref: string) => boolean;
  readonly pullRequestBase: string;
}

const PULL_REQUEST = "pull_request";
const ZERO_SHA = /^0+$/u;
const LAST_COMMIT = "HEAD^";

function chosen(asked: Asked): Outcome<string> {
  if (asked.event !== PULL_REQUEST) {
    if (asked.before === "" || ZERO_SHA.test(asked.before)) {
      return { ok: true, value: LAST_COMMIT };
    }
    return { ok: true, value: asked.before };
  }
  if (asked.pullRequestBase === "") {
    return { ok: false, reason: "the pull_request run names no base (github.event.pull_request.base.sha is empty)." };
  }
  return { ok: true, value: asked.pullRequestBase };
}

export function lintBase(asked: Asked): Outcome<string> {
  const base = chosen(asked);
  if (!base.ok || asked.hasCommit(base.value)) {
    return base;
  }
  return {
    ok: false,
    reason: `the ${asked.event} run's base ${base.value} is missing from the checkout. Fetch it with fetch-depth: 0.`,
  };
}
