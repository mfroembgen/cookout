import { expect, it, onTestFinished } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { removeSecrets } from "../lib/test-results-secrets.ts";
import { testResultsUploadFindings } from "../lib/test-results-uploads.ts";
import { tmpdir } from "node:os";

const TOKEN = "cookout_a1B2-c3_D4a1B2-c3_D4a1B2-c3_D4a1B2-c3_D4abc";
const FAILED = "command.browser-a-person-sees-a-call-chromium";
const SNAPSHOT = `# Page snapshot\n\n\`\`\`yaml\n- article "Parent message":\n  - text: e2e-k3j9x0qa-person\n\`\`\`\n`;
const SCREENSHOT = "\u0089PNG\r\n\u001A\n";
const WORKFLOWS = ".github/workflows";

function sampleArtifact(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "test-results-secrets-"));
  onTestFinished(() => {
    rmSync(dir, { force: true, recursive: true });
  });
  mkdirSync(path.join(dir, FAILED));
  writeFileSync(path.join(dir, ".last-run.json"), JSON.stringify({ failedTests: ["1"], status: "failed" }));
  writeFileSync(path.join(dir, FAILED, "error-context.md"), SNAPSHOT);
  writeFileSync(path.join(dir, FAILED, "test-failed-1.png"), SCREENSHOT, "latin1");
  return dir;
}

function withFile(file: string, content: string): string {
  const dir = sampleArtifact();
  writeFileSync(path.join(dir, FAILED, file), content);
  return dir;
}

function heldLines(dir: string, known: readonly string[] = []): readonly string[] {
  return removeSecrets({ dir, known }).map(({ file, what }) => `${file}: ${what.join(", ")}`);
}

function left(dir: string): readonly string[] {
  return readdirSync(dir, { encoding: "utf8", recursive: true }).toSorted();
}

it("keeps a failed test's page snapshot, screenshot and last-run file that hold no credential", {
  timeout: 10_000,
}, () => {
  expect.hasAssertions();

  const dir = sampleArtifact();
  removeSecrets({ dir, known: [] });

  expect([left(dir), readFileSync(path.join(dir, FAILED, "error-context.md"), "utf8")]).toStrictEqual([
    [".last-run.json", FAILED, `${FAILED}/error-context.md`, `${FAILED}/test-failed-1.png`],
    SNAPSHOT,
  ]);
});

it.each([
  ["session.md", `- text: ${TOKEN}`, "a cookout token or session"],
  ["link.md", "- link: https://cookout.fly.dev/#/login-link/abc", "a login link"],
  ["calls.md", "POST https://cookout.fly.dev/v1/login-links/redeem", "a login link's redemption"],
  ["headers.json", JSON.stringify({ authorization: "Bearer abc" }), "an Authorization header"],
  ["cookie.txt", "Cookie: cookout_session=abc", "the session cookie"],
  ["trace.zip", "PK\u0003\u0004", "a trace, whose compressed requests can't be checked"],
])("removes a file %s that holds %s, naming what it held", { timeout: 10_000 }, (file, content, what) => {
  expect.hasAssertions();
  expect(heldLines(withFile(file, content))).toStrictEqual([`${FAILED}/${file}: ${what}`]);
});

it("removes a file that holds the run's own credential, whatever its shape", { timeout: 10_000 }, () => {
  expect.hasAssertions();
  expect(heldLines(withFile("own.md", "- text: plain-admin-secret"), ["", "plain-admin-secret"])).toStrictEqual([
    `${FAILED}/own.md: the run's own credential`,
  ]);
});

it("leaves the other files when it removes one that holds a credential", { timeout: 10_000 }, () => {
  expect.hasAssertions();

  const dir = withFile("session.md", `- text: ${TOKEN}`);
  removeSecrets({ dir, known: [] });

  expect(left(dir)).toStrictEqual([
    ".last-run.json",
    FAILED,
    `${FAILED}/error-context.md`,
    `${FAILED}/test-failed-1.png`,
  ]);
});

it("never names the credential it found", { timeout: 10_000 }, () => {
  expect.hasAssertions();

  const held = removeSecrets({ dir: withFile("session.md", TOKEN), known: [] });

  expect(JSON.stringify(held)).not.toContain(TOKEN);
});

it("finds nothing in a test-results folder a passing or unstarted run never made", { timeout: 10_000 }, () => {
  expect.hasAssertions();

  const dir = path.join(tmpdir(), "test-results-secrets-none");

  expect(removeSecrets({ dir, known: [] })).toStrictEqual([]);
});

function workflowFiles(): readonly { readonly path: string; readonly text: string }[] {
  return readdirSync(WORKFLOWS).map((name) => ({
    path: name,
    text: readFileSync(path.join(WORKFLOWS, name), "utf8"),
  }));
}

it("the repo's workflows upload each e2e run's test results only on failure, by job and attempt, after removing credentials", {
  timeout: 10_000,
}, () => {
  expect.hasAssertions();
  expect(testResultsUploadFindings(workflowFiles())).toStrictEqual([]);
});

const E2E_JOB = `name: Check\njobs:\n  e2e-docker:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm e2e:docker\n`;
const REMOVAL = `      - id: secrets\n        if: failure() || cancelled()\n        run: node scripts/test-results-secrets.ts packages/e2e/test-results\n`;

function upload(name: string): string {
  return `      - if: (failure() || cancelled()) && steps.secrets.outcome == 'success'\n        uses: actions/upload-artifact@v4\n        with:\n          name: ${name}\n          path: packages/e2e/test-results\n          retention-days: 14\n`;
}

function findings(text: string): readonly string[] {
  return testResultsUploadFindings([{ path: "check.yml", text }]);
}

it("refuses a job that runs the e2e suite without removing credentials from its test results", {
  timeout: 10_000,
}, () => {
  expect.hasAssertions();
  expect(
    findings(`${E2E_JOB}${upload(`e2e-test-results-e2e-docker-attempt-\${{ github.run_attempt }}`)}`),
  ).toStrictEqual([
    `check.yml: job e2e-docker runs the e2e suite with no step "id: secrets" running "node scripts/test-results-secrets.ts packages/e2e/test-results" if "failure() || cancelled()"`,
  ]);
});

it("refuses a job that removes credentials but uploads nothing after", { timeout: 10_000 }, () => {
  expect.hasAssertions();
  expect(findings(`${E2E_JOB}${REMOVAL}`)).toStrictEqual([
    "check.yml: job e2e-docker runs the e2e suite but uploads no packages/e2e/test-results after removing their credentials",
  ]);
});

it("refuses an e2e upload a re-run would overwrite", { timeout: 10_000 }, () => {
  expect.hasAssertions();
  expect(findings(`${E2E_JOB}${REMOVAL}${upload("e2e-test-results-e2e-docker")}`)).toStrictEqual([
    `check.yml: job e2e-docker names its e2e upload "e2e-test-results-e2e-docker", not by job and attempt`,
    `check.yml: job e2e-docker uploads "e2e-test-results-e2e-docker", which a re-run's attempt would overwrite`,
  ]);
});

it("passes a job that removes credentials and then uploads by job and attempt", { timeout: 10_000 }, () => {
  expect.hasAssertions();
  expect(
    findings(`${E2E_JOB}${REMOVAL}${upload(`e2e-test-results-e2e-docker-attempt-\${{ github.run_attempt }}`)}`),
  ).toStrictEqual([]);
});
