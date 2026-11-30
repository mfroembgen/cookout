import { expect, it } from "vitest";
import { lintBase } from "../lib/lint-base.ts";

const V1 = "1111111111111111111111111111111111111111";
const BEFORE = "2222222222222222222222222222222222222222";
const REPLACED_HEAD = "3333333333333333333333333333333333333333";
const ZERO = "0000000000000000000000000000000000000000";

function fetched(...refs: readonly string[]): (ref: string) => boolean {
  return (ref) => refs.includes(ref);
}

it("a push to v1 judges the push's range from its before SHA", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: BEFORE, event: "push", hasCommit: fetched(BEFORE, "HEAD^"), pullRequestBase: "" }),
  ).toStrictEqual({
    ok: true,
    value: BEFORE,
  });
});

it("a push that opens a branch, with an all-zero before SHA, judges the last commit", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(lintBase({ before: ZERO, event: "push", hasCommit: fetched("HEAD^"), pullRequestBase: "" })).toStrictEqual({
    ok: true,
    value: "HEAD^",
  });
});

it("a dispatched run, with no before SHA, judges the last commit", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: "", event: "workflow_dispatch", hasCommit: fetched("HEAD^"), pullRequestBase: "" }),
  ).toStrictEqual({
    ok: true,
    value: "HEAD^",
  });
});

it("an opened pull request judges the whole pull request against its base", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: "", event: "pull_request", hasCommit: fetched(V1, "HEAD^"), pullRequestBase: V1 }),
  ).toStrictEqual({
    ok: true,
    value: V1,
  });
});

it("a pull request synchronized after a force push judges against its base, not the head it replaced", {
  timeout: 1000,
}, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: REPLACED_HEAD, event: "pull_request", hasCommit: fetched(V1, "HEAD^"), pullRequestBase: V1 }),
  ).toStrictEqual({ ok: true, value: V1 });
});

it("fails naming the base when it is missing from the checkout, rather than falling back", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: "", event: "pull_request", hasCommit: fetched("HEAD^"), pullRequestBase: V1 }),
  ).toStrictEqual({
    ok: false,
    reason: `the pull_request run's base ${V1} is missing from the checkout. Fetch it with fetch-depth: 0.`,
  });
});

it("fails when a pull request run names no base", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    lintBase({ before: BEFORE, event: "pull_request", hasCommit: fetched(BEFORE), pullRequestBase: "" }),
  ).toStrictEqual({
    ok: false,
    reason: "the pull_request run names no base (github.event.pull_request.base.sha is empty).",
  });
});
