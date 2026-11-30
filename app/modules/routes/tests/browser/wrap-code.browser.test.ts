import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import { inPane } from "./regions.ts";
import { logInToChannels } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const FENCE = "```";
const LONG_WORDS = 60;
const LONG = Array.from(Array.from({ length: LONG_WORDS }).keys(), (at) => `word${String(at)}`).join(" ");
const TS = `const line = "${LONG}";\nconst next = 1;`;
const DIFF = `@@ -1 +1 @@\n-${LONG}\n+${LONG} more`;

interface Scrolling {
  readonly sideways: boolean[];
  readonly copied: string[];
}

function feed(page: Page): Locator {
  return inPane(page).getByRole("feed", { exact: true, name: "Messages" });
}

function wrapCode(page: Page): Locator {
  return inPane(page).getByRole("switch", { exact: true, name: "Wrap code" });
}

async function openChannel(page: Page, channel: string): Promise<void> {
  await adminClient().createChannel({ name: channel });
  await adminClient().createMessage({
    channel,
    text: `Long code\n\n${FENCE}ts\n${TS}\n${FENCE}\n\n${FENCE}diff\n${DIFF}\n${FENCE}`,
  });
  const { token } = await newIdentity({ kind: "human", name: `${channel}-reader` });
  await logInToChannels({ page, token });
  await page.goto(`/#/channels/${channel}`);

  await expect(feed(page).locator('[data-token="keyword"]').first()).toHaveText("const");
}

async function scrolling(page: Page): Promise<Scrolling> {
  const shown = await page.evaluate(() => {
    const found: Scrolling = { copied: [], sideways: [] };
    const selection = globalThis.getSelection();
    if (selection === null) {
      return found;
    }
    for (const block of globalThis.document.querySelectorAll("article pre")) {
      selection.selectAllChildren(block);
      found.copied.push(selection.toString());
      found.sideways.push(block.scrollWidth > block.clientWidth);
    }
    return found;
  });
  return shown;
}

async function reloaded(page: Page): Promise<Scrolling> {
  await page.reload();

  await expect(feed(page).locator('[data-token="keyword"]').first()).toHaveText("const");

  const shown = await scrolling(page);
  return shown;
}

async function turnWrapCode(page: Page, channel: string, on: boolean): Promise<void> {
  await page.goto("/#/settings/appearance");
  await wrapCode(page).focus();
  await page.keyboard.press("Space");

  await expect(wrapCode(page)).toHaveAttribute("aria-checked", String(on));
  await expect(page.locator("html[data-wrap-code]")).toHaveCount(Number(on));

  await page.goto(`/#/channels/${channel}`);

  await expect(feed(page).locator('[data-token="keyword"]').first()).toHaveText("const");
}

test("Wrap code wraps long lines in code blocks with no sideways scroll, survives a reload, and copies the original lines", async ({
  page,
}) => {
  const channel = unique("browser-wrap-code");
  await openChannel(page, channel);
  const before = await scrolling(page);
  await turnWrapCode(page, channel, true);
  const wrapped = await scrolling(page);
  const kept = await reloaded(page);
  await turnWrapCode(page, channel, false);

  expect([before, wrapped, kept, await scrolling(page)]).toStrictEqual([
    { copied: [TS, DIFF], sideways: [true, true] },
    { copied: [TS, DIFF], sideways: [false, false] },
    { copied: [TS, DIFF], sideways: [false, false] },
    { copied: [TS, DIFF], sideways: [true, true] },
  ]);
});
