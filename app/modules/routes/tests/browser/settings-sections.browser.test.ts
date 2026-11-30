import type { Locator, Page } from "@playwright/test";
import { test as base, expect } from "@playwright/test";
import { inPane, inProfile } from "./regions.ts";
import { createTestAgent } from "../../../testing/index.ts";
import { logIn } from "./login.ts";
import { newIdentity } from "./people.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);
const NONE = 0;
const HALF = 2;
const NO_WIDTH = 0;

async function widthOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) {
    return NO_WIDTH;
  }
  return box.width;
}

function formDialog(page: Page): Locator {
  return page.getByRole("dialog", { exact: true, name: "Create an agent" });
}

function sections(page: Page): Locator {
  return inPane(page).getByRole("heading", { exact: true, level: 2 });
}

function focusedHeading(page: Page, name: string): Locator {
  return inPane(page).getByRole("heading", { exact: true, level: 2, name });
}

test("Settings shows exactly Account, Appearance and Sessions, and nothing of the agents you own", async ({ page }) => {
  const human = unique("browser-settings-only-human");
  const agent = unique("browser-settings-only-bot");
  const me = await newIdentity({ kind: "human", name: human });
  await createTestAgent({ by: me.client, name: agent });
  await logIn({ page, token: me.token, url: "/#/settings" });

  await expect(sections(page)).toHaveText(["Account", "Appearance", "Sessions"]);
  await expect(inPane(page).getByRole("form", { exact: true, name: "Your display name" })).toBeVisible();
  await expect(inPane(page).getByRole("button", { exact: true, name: "Set avatar" })).toBeVisible();
  await expect(inPane(page).getByRole("button", { exact: true, name: "Send a login link" })).toBeVisible();
  await expect(inPane(page)).not.toContainText(agent);
});

const OLD_LINKS = [
  { from: "profile", heading: "Account", to: "account" },
  { from: "agents", heading: "Account", to: "account" },
  { from: "theme", heading: "Appearance", to: "appearance" },
  { from: "display", heading: "Appearance", to: "appearance" },
] as const;

for (const { from, heading, to } of OLD_LINKS) {
  test(`an old #/settings/${from} link lands on #/settings/${to}, its heading focused`, async ({ page }) => {
    const { token } = await newIdentity({ kind: "human", name: unique(`browser-settings-old-${from}`) });
    await logIn({ page, token, url: `/#/settings/${from}` });

    await expect(page).toHaveURL(new RegExp(`#/settings/${to}$`, "u"));
    await expect(focusedHeading(page, heading)).toBeFocused();
  });
}

async function createAgentFromPeople(page: Page, made: string): Promise<void> {
  await inPane(page).getByRole("button", { exact: true, name: "Create an agent" }).click();
  await formDialog(page).getByLabel("New agent's name", { exact: true }).fill(made);
  await formDialog(page).getByLabel("Its display name", { exact: true }).fill("Made bot");
  await formDialog(page).getByRole("button", { exact: true, name: "Create" }).click();
}

test("the Create an agent button in the People & agents header makes the agent and opens its profile", async ({
  page,
}) => {
  const { token } = await newIdentity({ kind: "human", name: unique("browser-people-create-human") });
  const made = unique("browser-people-create-bot");
  await logIn({ page, token, url: "/#/people" });
  await createAgentFromPeople(page, made);

  await expect(page).toHaveURL(new RegExp(`#/people/${made}$`, "u"));
  await expect(formDialog(page)).toHaveCount(NONE);
  await expect(inProfile(page).getByRole("heading", { level: 3 })).toHaveText(`Made bot@${made}agent`);
  await expect(inProfile(page).getByRole("button", { exact: true, name: "Make key" })).toBeVisible();
});

test("the This browser tag on a session card is only as wide as its words", async ({ page }) => {
  const { token } = await newIdentity({ kind: "human", name: unique("browser-settings-tag") });
  await logIn({ page, token, url: "/#/settings/session" });
  const tag = inPane(page).getByText("This browser", { exact: true });
  const card = inPane(page)
    .getByRole("group")
    .filter({ has: page.getByText("This browser", { exact: true }) });
  const [tagWidth, cardWidth] = await Promise.all([widthOf(tag), widthOf(card)]);

  expect(tagWidth).toBeLessThan(cardWidth / HALF);
});
