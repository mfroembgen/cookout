import { lintBase } from "./lib/lint-base.ts";
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { unwrap } from "./lib/tools.ts";

const EXIT_SUCCESS = 0;

const { values } = parseArgs({
  options: {
    before: { default: "", type: "string" },
    event: { default: "", type: "string" },
    "pull-request-base": { default: "", type: "string" },
  },
});

function hasCommit(ref: string): boolean {
  return spawnSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).status === EXIT_SUCCESS;
}

const base = unwrap(
  "lint-base",
  lintBase({
    before: values.before,
    event: values.event,
    hasCommit,
    pullRequestBase: values["pull-request-base"],
  }),
);
console.log(`BASE=${base}`);
