import { parse } from "yaml";

interface WorkflowFile {
  readonly path: string;
  readonly text: string;
}

interface Step {
  readonly key: string;
  readonly if: string;
  readonly name: string;
  readonly path: string;
  readonly retention: string;
  readonly run: string;
  readonly uses: string;
  readonly upload: string;
}

interface Job {
  readonly file: string;
  readonly name: string;
  readonly steps: readonly Step[];
}

const E2E_RESULTS = "packages/e2e/test-results";
const E2E_RUNS = ["pnpm e2e:docker", "pnpm --filter ./packages/e2e test"];
const REMOVAL_RUN = `node scripts/test-results-secrets.ts ${E2E_RESULTS}`;
const REMOVAL_ID = "secrets";
const ON_FAILURE = "failure() || cancelled()";
const AFTER_REMOVAL = `(${ON_FAILURE}) && steps.${REMOVAL_ID}.outcome == 'success'`;
const UPLOAD = "actions/upload-artifact@";
const ATTEMPT = `-attempt-\${{ github.run_attempt }}`;
const KEPT_DAYS = "14";
const MISSING = -1;
const NEXT = 1;
const NONE = 0;

function recordOf(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return Object.fromEntries(Object.entries(value));
  }
  return {};
}

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

function stepOf(value: unknown): Step {
  const step = recordOf(value);
  const inputs = recordOf(step["with"]);
  return {
    if: textOf(step["if"]),
    key: textOf(step["id"]),
    name: textOf(step["name"]),
    path: textOf(inputs["path"]),
    retention: textOf(inputs["retention-days"]),
    run: textOf(step["run"]),
    upload: textOf(inputs["name"]),
    uses: textOf(step["uses"]),
  };
}

function stepsOf(job: unknown): readonly Step[] {
  const { steps } = recordOf(job);
  if (!Array.isArray(steps)) {
    return [];
  }
  return steps.map((step) => stepOf(step));
}

function jobsOf(file: WorkflowFile): readonly Job[] {
  const jobs = recordOf(recordOf(parse(file.text))["jobs"]);
  return Object.entries(jobs).map(([name, job]: readonly [string, unknown]) => ({
    file: file.path,
    name,
    steps: stepsOf(job),
  }));
}

function unless(holds: boolean, finding: string): readonly string[] {
  if (holds) {
    return [];
  }
  return [finding];
}

function runsE2e(job: Job): boolean {
  return job.steps.some((step) => E2E_RUNS.some((run) => step.run.includes(run)));
}

function isE2eUpload(step: Step): boolean {
  return step.uses.startsWith(UPLOAD) && step.path === E2E_RESULTS;
}

function stepFindings(job: Job, step: Step): readonly string[] {
  const at = `${job.file}: job ${job.name}`;
  return [
    ...unless(step.if === AFTER_REMOVAL, `${at} uploads ${E2E_RESULTS} on "${step.if}", not "${AFTER_REMOVAL}"`),
    ...unless(
      step.upload === `e2e-test-results-${job.name}${ATTEMPT}`,
      `${at} names its e2e upload "${step.upload}", not by job and attempt`,
    ),
    ...unless(step.retention === KEPT_DAYS, `${at} keeps its e2e upload "${step.retention}" days, not ${KEPT_DAYS}`),
  ];
}

function uploadFindings(job: Job, removal: number): readonly string[] {
  const uploads = job.steps.slice(removal + NEXT).filter((step) => isE2eUpload(step));
  if (uploads.length === NONE) {
    return [
      `${job.file}: job ${job.name} runs the e2e suite but uploads no ${E2E_RESULTS} after removing their credentials`,
    ];
  }
  return uploads.flatMap((step) => stepFindings(job, step));
}

function e2eFindings(job: Job): readonly string[] {
  if (!runsE2e(job)) {
    return [];
  }
  const removal = job.steps.findIndex(
    (step) => step.run === REMOVAL_RUN && step.key === REMOVAL_ID && step.if === ON_FAILURE,
  );
  if (removal === MISSING) {
    return [
      `${job.file}: job ${job.name} runs the e2e suite with no step "id: ${REMOVAL_ID}" running "${REMOVAL_RUN}" if "${ON_FAILURE}"`,
    ];
  }
  return uploadFindings(job, removal);
}

function attemptFindings(job: Job): readonly string[] {
  return job.steps
    .filter(
      (step) => step.uses.startsWith(UPLOAD) && step.upload.includes("test-results") && !step.upload.endsWith(ATTEMPT),
    )
    .map((step) => `${job.file}: job ${job.name} uploads "${step.upload}", which a re-run's attempt would overwrite`);
}

function testResultsUploadFindings(files: readonly WorkflowFile[]): readonly string[] {
  const jobs = files.flatMap((file) => jobsOf(file));
  return [...jobs.flatMap((job) => e2eFindings(job)), ...jobs.flatMap((job) => attemptFindings(job))];
}

export { testResultsUploadFindings };
