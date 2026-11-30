# A pull request's lint base is its base, not its previous head

2026-11-29 (mattpocock/cookout#1030; Matt, board msg 8958: "Keep shipping releases"). This adds to the "Which range it judges" decision of `docs/adr/0109-the-lint-config-guard-runs-in-the-check-and-approval-is-a-commit-trailer.md`, which predates Check running on pull requests. The static job passed lint's baseline ratchet and drift's lint-config guard `--base` from `github.event.before` on every event. On a pull request's `synchronize` event that is the branch's previous head, and the changesets bot force-pushes `changeset-release/v1` on every change to v1, so that commit is unreachable even with `fetch-depth: 0`. Both checks failed with a missing base, and every Version Packages pull request, and any worker's pull request after a force push or a rebase, had a red `static`.

## Decision

- **On a pull request, the base is the pull request's base**, `github.event.pull_request.base.sha`. The ratchet and the guard judge the whole pull request against v1, which is what a pull request's Check means, whether the run came from opening it or from a push to it.
- **On a push to v1, the base stays the push's `before` SHA**, and `HEAD^` when there is none (a dispatched run) or it is all zeros (a new branch).
- **A base missing from the checkout fails the step**, with one line naming it. It never falls back to a nearer commit, which would let a loosening earlier in the range through unjudged.
- The choice is `scripts/lib/lint-base.ts`, run by `scripts/lint-base.ts` in the static job's "Pick the lint baseline's base" step and tested in `scripts/tests/lint-base.test.ts`.

## Considered options

- **The merge base of HEAD with the pull request's base**: not needed. A pull request's Check checks out GitHub's merge with v1, whose first parent is the base, so the base itself already bounds exactly the pull request's changes.
- **Falling back to `HEAD^` when `before` is missing**: rejected. On a merge commit `HEAD^` is v1, so it would work here by accident, but on a push it would judge one commit of a longer range.
