import { adminClient, newIdentity } from "./identities.ts";
import { clockStallingInTheFirstLineTokenized, clockStopped, clockTickingOnEveryRead } from "./clock.ts";
import { expect, it } from "vitest";
import { inPane } from "./regions.ts";
import { openAt } from "./render.tsx";
import { waitFor } from "@testing-library/react";

const FENCE = "```";
const ONE_BLOCK = 1;
const TWO_BLOCKS = 2;
const TERMS_PAST_THE_TIME_LIMIT = 1000;
const EVERY_LANGUAGE: readonly (readonly [string, string])[] = [
  ["tsx", "const view = <p>hi</p>;"],
  ["JS", "let count = 1;"],
  ["jsx", "const view = <p>hi</p>;"],
  ["json", '{ "key": true }'],
  ["sh", "echo $HOME"],
  ["yml", "key: value"],
  ["css", "p { color: red; }"],
  ["html", "<p>hi</p>"],
  ["sql", "SELECT 1;"],
  ["md", "# Title"],
  ["py", "def go(): pass"],
  ["typescript", "type Id = string;"],
];

interface Shown {
  readonly texts: (selector: string) => readonly string[];
  readonly close: () => void;
}

function textsIn(body: () => Element): (selector: string) => readonly string[] {
  return (selector) => {
    const texts: string[] = [];
    for (const element of body().querySelectorAll(selector)) {
      texts.push(element.textContent);
    }
    return texts;
  };
}

async function shownMessage(channel: string, text: string, seen: string): Promise<Shown> {
  const reader = await newIdentity({ kind: "human", name: `${channel}-reader` });
  await adminClient().createChannel({ name: channel });
  await adminClient().createMessage({ channel, text });
  const close = openAt({ client: reader.client, hash: `#/channels/${channel}` });
  const found = await inPane().findByText(seen);
  const body = found.closest("article");
  if (body === null) {
    throw new Error("The message is not in an article.");
  }
  return { close, texts: textsIn(() => body) };
}

async function highlighted(shown: Shown, blocks: number): Promise<void> {
  await waitFor(() => {
    expect(shown.texts("pre code[data-highlighted]")).toHaveLength(blocks);
  });
}

it("a ts code block shows its keywords, strings and comments as highlighted tokens", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  clockStopped();
  const code = 'const greeting = "hello"; // say it\n';
  const shown = await shownMessage("web-code-ts", `Look:\n\n${FENCE}ts\n${code}${FENCE}`, "Look:");
  await highlighted(shown, ONE_BLOCK);

  expect([
    shown.texts('[data-token="keyword"]'),
    shown.texts('[data-token="string-expression"], [data-token="string"]'),
    shown.texts('[data-token="comment"]'),
    shown.texts("pre code"),
  ]).toStrictEqual([["const", "="], ['"hello"'], ["// say it"], [code]]);

  shown.close();
});

it("a ts code block whose tokenizing runs out of time shows every line plain, none cut short", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  clockTickingOnEveryRead();
  const terms = Array.from({ length: TERMS_PAST_THE_TIME_LIMIT }, () => "a").join(" + ");
  const code = `const greeting = "hello";\nconst sum = ${terms};\n`;
  const shown = await shownMessage("web-code-slow", `Slow:\n\n${FENCE}ts\n${code}${FENCE}`, "Slow:");
  await highlighted(shown, ONE_BLOCK);

  expect([shown.texts('pre [data-token]:not([data-token="foreground"])'), shown.texts("pre code")]).toStrictEqual([
    [],
    [code],
  ]);

  shown.close();
});

it("a ts code block whose first line stalls past the time limit once, as while its regexes compile, still shows highlighted", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  clockStallingInTheFirstLineTokenized();
  const code = 'const greeting = "hello";\n';
  const shown = await shownMessage("web-code-stall", `Stalled:\n\n${FENCE}ts\n${code}${FENCE}`, "Stalled:");
  await highlighted(shown, ONE_BLOCK);

  expect([shown.texts('[data-token="keyword"]'), shown.texts("pre code")]).toStrictEqual([["const", "="], [code]]);

  shown.close();
});

it("a code block in an unknown language, or none, stays plain text", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const text = ["Plain:", `${FENCE}rust\nfn main() {}\n${FENCE}`, `${FENCE}\nconst plain = 1;\n${FENCE}`].join("\n\n");
  const shown = await shownMessage("web-code-plain", text, "Plain:");

  expect([shown.texts("pre code"), shown.texts("pre [data-token]"), shown.texts("pre [data-language]")]).toStrictEqual([
    ["fn main() {}\n", "const plain = 1;\n"],
    [],
    [],
  ]);

  shown.close();
});

it("a diff code block marks its added, removed and hunk lines and keeps every sign", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const diff = "--- a/x.ts\n+++ b/x.ts\n@@ -1,2 +1,2 @@\n kept\n-old line\n+new line\n";
  const shown = await shownMessage("web-code-diff", `Change:\n\n${FENCE}diff\n${diff}${FENCE}`, "Change:");

  expect([
    shown.texts('[data-diff="added"]'),
    shown.texts('[data-diff="removed"]'),
    shown.texts('[data-diff="hunk"]'),
    shown.texts('[data-diff="context"]'),
    shown.texts("pre code"),
  ]).toStrictEqual([
    ["+new line\n"],
    ["-old line\n"],
    ["@@ -1,2 +1,2 @@\n"],
    ["--- a/x.ts\n", "+++ b/x.ts\n", " kept\n"],
    [diff],
  ]);

  shown.close();
});

it("html inside a highlighted code block shows as text and never as elements", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const code = 'const html = "<script>alert(1)</script>";\nconst img = `<img src="x" onerror="alert(2)">`;\n';
  const text = `Unsafe:\n\n${FENCE}html\n<script>alert(3)</script>\n<img src="x" onerror="alert(4)">\n${FENCE}\n\n${FENCE}ts\n${code}${FENCE}`;
  const shown = await shownMessage("web-code-unsafe", text, "Unsafe:");
  await highlighted(shown, TWO_BLOCKS);

  expect([shown.texts("script, img"), shown.texts("pre code")]).toStrictEqual([
    [],
    ['<script>alert(3)</script>\n<img src="x" onerror="alert(4)">\n', code],
  ]);

  shown.close();
});

it("a code block in each listed language, or one of its aliases, shows highlighted", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  const blocks = EVERY_LANGUAGE.map(([lang, code]) => `${FENCE}${lang}\n${code}\n${FENCE}`);
  const shown = await shownMessage("web-code-every", ["Every language:", ...blocks].join("\n\n"), "Every language:");
  await highlighted(shown, EVERY_LANGUAGE.length);

  expect(shown.texts("pre code")).toStrictEqual(EVERY_LANGUAGE.map(([, code]) => `${code}\n`));

  shown.close();
});
