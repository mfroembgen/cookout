import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import { inPane } from "./regions.ts";
import { logInToChannels } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const FENCE = "```";
const TS = 'const greeting = "hello";\n';
const DIFF = "@@ -1 +1 @@\n-old line\n+new line\n";
const TS_GRAMMAR = String.raw`"scopeName\":\"source.ts\"`;

type Theme = "dark" | "light";

interface Colours {
  readonly keyword: string;
  readonly added: string;
  readonly removed: string;
}

const COLOURS: Readonly<Record<Theme, Colours>> = {
  dark: { added: "rgba(62, 207, 113, 0.16)", keyword: "rgb(255, 123, 156)", removed: "rgba(255, 97, 102, 0.16)" },
  light: { added: "rgba(31, 157, 76, 0.14)", keyword: "rgb(196, 32, 79)", removed: "rgba(217, 48, 54, 0.12)" },
};

function scriptsLoaded(page: Page): readonly string[] {
  const scripts: string[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") {
      scripts.push(response.url());
    }
  });
  return scripts;
}

function feed(page: Page): Locator {
  return inPane(page).getByRole("feed", { exact: true, name: "Messages" });
}

async function openChannel(page: Page, channel: string): Promise<void> {
  await adminClient().createChannel({ name: channel });
  await adminClient().createMessage({ channel, text: "No code here" });
  const { token } = await newIdentity({ kind: "human", name: `${channel}-reader` });
  await logInToChannels({ page, token });
  await page.goto(`/#/channels/${channel}`);

  await expect(feed(page).getByText("No code here", { exact: true })).toBeVisible();
}

async function coloursShownIn(page: Page, theme: Theme): Promise<void> {
  await page.evaluate((chosen) => {
    globalThis.localStorage.setItem("cookout-theme", chosen);
  }, theme);
  await page.reload();

  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

  const keyword = feed(page).locator('[data-token="keyword"]').first();

  await expect(keyword).toHaveText("const");
  await expect(keyword).toHaveCSS("color", COLOURS[theme].keyword);
  await expect(feed(page).locator('[data-diff="added"]')).toHaveCSS("background-color", COLOURS[theme].added);
  await expect(feed(page).locator('[data-diff="removed"]')).toHaveCSS("background-color", COLOURS[theme].removed);

  await feed(page)
    .getByRole("article")
    .last()
    .screenshot({ path: test.info().outputPath(`code-${theme}.png`) });
}

async function scriptHas(page: Page, url: string): Promise<boolean> {
  const response = await page.request.get(url);
  const body = await response.text();
  return body.includes(TS_GRAMMAR);
}

async function highlighterLoaded(page: Page, scripts: readonly string[]): Promise<boolean> {
  const found = await Promise.all(
    scripts.map(async (url) => {
      const has = await scriptHas(page, url);
      return has;
    }),
  );
  return found.includes(true);
}

test("the highlighter loads only once a code block in a known language is on screen", async ({ page }) => {
  const scripts = scriptsLoaded(page);
  const channel = unique("browser-code-lazy");
  await openChannel(page, channel);

  expect(await highlighterLoaded(page, scripts)).toBe(false);

  await adminClient().createMessage({ channel, text: `${FENCE}ts\n${TS}${FENCE}` });

  await expect(feed(page).locator('[data-token="keyword"]').first()).toHaveText("const");
  await expect
    .poll(async () => {
      const loaded = await highlighterLoaded(page, scripts);
      return loaded;
    })
    .toBe(true);
});

test("highlighted code and diff lines take their colours from the theme, light and dark", async ({ page }) => {
  const channel = unique("browser-code-themes");
  await openChannel(page, channel);
  await adminClient().createMessage({ channel, text: `${FENCE}ts\n${TS}${FENCE}\n\n${FENCE}diff\n${DIFF}${FENCE}` });

  await coloursShownIn(page, "dark");
  await coloursShownIn(page, "light");
});

test("selecting a highlighted block or a diff block copies its raw text", async ({ page }) => {
  const channel = unique("browser-code-copy");
  await openChannel(page, channel);
  await adminClient().createMessage({ channel, text: `${FENCE}ts\n${TS}${FENCE}\n\n${FENCE}diff\n${DIFF}${FENCE}` });

  await expect(feed(page).locator('[data-token="keyword"]').first()).toHaveText("const");

  const copied = await page.evaluate(() => {
    const texts: string[] = [];
    const selection = globalThis.getSelection();
    if (selection === null) {
      return texts;
    }
    for (const block of globalThis.document.querySelectorAll("article pre")) {
      selection.selectAllChildren(block);
      texts.push(selection.toString());
    }
    return texts;
  });

  expect(copied).toStrictEqual([TS.trimEnd(), DIFF.trimEnd()]);
});
