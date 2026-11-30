import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import { inPane } from "./regions.ts";
import { logInToChannels } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

async function channelLinking(page: Page, target: string): Promise<Locator> {
  const home = unique("browser-chlink-home");
  await adminClient().createChannel({ name: target });
  await adminClient().createChannel({ name: home });
  await adminClient().createMessage({ channel: home, text: `Moved to #${target} for now` });
  const { token } = await newIdentity({ kind: "human", name: `${home}-reader` });
  await logInToChannels({ page, token });
  await page.goto(`/#/channels/${home}`);
  return inPane(page)
    .getByRole("feed", { exact: true, name: "Messages" })
    .getByRole("link", { exact: true, name: `#${target}` });
}

test("Enter on a focused #name link in a message opens that channel", async ({ page }) => {
  const target = unique("browser-chlink-target");
  const link = await channelLinking(page, target);

  await link.focus();
  await page.keyboard.press("Enter");

  await expect(inPane(page).getByRole("heading", { exact: true, level: 1, name: `#${target}` })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/channels/${target}$`, "u"));
});
