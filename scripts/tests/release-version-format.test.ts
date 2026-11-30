import { expect, it, onTestFinished } from "vitest";
import { field, parseJson, text as textOf } from "../lib/json.ts";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const PASSED = 0;
const BIN = path.resolve("node_modules/.bin");
const WITH_BIN = 'PATH="$0:$PATH" exec sh -c "$1"';
const SETUP = [
  ["init", "-q", "-b", "v1"],
  ["config", "user.email", "test@example.com"],
  ["config", "user.name", "Test"],
  ["config", "commit.gpgsign", "false"],
  ["add", "."],
  ["commit", "-q", "-m", "Add a changeset"],
] as const;

function rootVersionScript(): string {
  const manifest = parseJson(readFileSync("package.json", "utf8"));
  return textOf(field(field(manifest, "scripts"), "version")) ?? "";
}

function runWithBin(cwd: string, command: string): number | null {
  return spawnSync("/bin/sh", ["-c", WITH_BIN, BIN, command], { cwd, encoding: "utf8" }).status;
}

function write(dir: string, files: Readonly<Record<string, string>>): void {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  }
}

function packageWithMultiParagraphChangeset(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "release-version-format-"));
  onTestFinished(() => {
    rmSync(dir, { force: true, recursive: true });
  });
  symlinkSync(path.resolve("node_modules"), path.join(dir, "node_modules"));
  write(dir, {
    ".changeset/config.json": JSON.stringify({
      access: "public",
      baseBranch: "main",
      changelog: "@changesets/cli/changelog",
      commit: false,
    }),
    ".changeset/two-paragraphs.md": "---\n'@ai-hero/cookout': patch\n---\n\nThe first paragraph.\n\nThe second one.\n",
    ".gitignore": "node_modules\n",
    "CHANGELOG.md": "# @ai-hero/cookout\n\n## 0.12.0\n\n### Patch Changes\n\n- Earlier.\n",
    "biome.json": readFileSync("biome.json", "utf8"),
    "package.json": JSON.stringify({
      name: "@ai-hero/cookout",
      scripts: { version: rootVersionScript() },
      version: "0.12.0",
    }),
  });
  for (const args of SETUP) {
    spawnSync("git", args, { cwd: dir });
  }
  return dir;
}

it("the version script leaves a multi-paragraph changeset's CHANGELOG.md formatted", { timeout: 60_000 }, () => {
  expect.hasAssertions();

  const dir = packageWithMultiParagraphChangeset();
  const versioned = runWithBin(dir, rootVersionScript());
  const changelog = readFileSync(path.join(dir, "CHANGELOG.md"), "utf8");
  const formatted = runWithBin(dir, "biome ci --linter-enabled=false CHANGELOG.md package.json");

  expect({ formatted, released: changelog.includes("The second one."), versioned }).toStrictEqual({
    formatted: PASSED,
    released: true,
    versioned: PASSED,
  });
});
