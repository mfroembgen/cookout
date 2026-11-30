import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import type { CookoutClient } from "../../../sdk/index.ts";
import { createTestAgent } from "../../../testing/index.ts";
import { inPane } from "./regions.ts";
import { logIn } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const AGENTS = 30;
const PAD = 2;
const FIRST = 0;
const LAST = 29;

interface Viewer {
  readonly client: CookoutClient;
  readonly token: string;
}

interface Cast {
  readonly gone: string;
  readonly mine: string;
  readonly prefix: string;
  readonly theirs: string;
}

function row(page: Page, name: string): Locator {
  return inPane(page)
    .getByRole("list", { exact: true, name: "Identities" })
    .getByRole("link", { exact: true, name: `${name}, Offline` });
}

function kind(page: Page, label: string): Locator {
  return inPane(page)
    .getByRole("radiogroup", { exact: true, name: "Kind" })
    .getByRole("radio", { exact: true, name: label });
}

function pageButton(page: Page, label: string): Locator {
  return inPane(page).getByRole("button", { exact: true, name: label });
}

function rangeText(page: Page, text: string): Locator {
  return inPane(page).getByText(text, { exact: true });
}

async function press(control: Locator, key: string): Promise<void> {
  await control.focus();
  await control.press(key);
}

async function viewerOf(prefix: string): Promise<Viewer> {
  const { client, token } = await newIdentity({ kind: "human", name: `${prefix}-viewer` });
  return { client, token };
}

async function agentOf(viewer: Viewer, name: string): Promise<void> {
  await createTestAgent({ by: viewer.client, displayName: name, name });
}

function aideName(prefix: string, at: number): string {
  return `${prefix}-aide-${String(at).padStart(PAD, "0")}`;
}

async function peopleFiltered(
  page: Page,
  { prefix, viewer }: { readonly prefix: string; readonly viewer: Viewer },
): Promise<void> {
  await logIn({ page, token: viewer.token, url: "/#/people" });
  await inPane(page).getByRole("textbox", { exact: true, name: "Filter by name" }).fill(prefix);
}

async function castOn(page: Page): Promise<Cast> {
  const prefix = unique("browser-people-mine");
  const viewer = await viewerOf(prefix);
  const cast = { gone: `${prefix}-gone`, mine: `${prefix}-mine`, prefix, theirs: `${prefix}-theirs` };
  await agentOf(viewer, cast.mine);
  await agentOf(viewer, cast.gone);
  await viewer.client.deactivateIdentity(cast.gone);
  await createTestAgent({ by: adminClient(), displayName: cast.theirs, name: cast.theirs, owner: "admin" });
  await peopleFiltered(page, { prefix, viewer });
  return cast;
}

async function manyOn(page: Page): Promise<string> {
  const prefix = unique("browser-people-pages");
  const viewer = await viewerOf(prefix);
  await Promise.all(
    [...Array.from({ length: AGENTS }).keys()].map(async (at) => {
      await agentOf(viewer, aideName(prefix, at));
    }),
  );
  await peopleFiltered(page, { prefix, viewer });
  return prefix;
}

test("Mine shows only your own agents", async ({ page }) => {
  const cast = await castOn(page);

  await expect(row(page, cast.theirs)).toBeVisible();

  await press(kind(page, "Mine 1"), "Space");

  await expect(row(page, cast.mine)).toBeVisible();
  await expect(row(page, cast.theirs)).toBeHidden();
  await expect(row(page, cast.gone)).toBeHidden();
});

test("Show deactivated combines with Mine, bringing back only your deactivated agents", async ({ page }) => {
  const cast = await castOn(page);
  await press(kind(page, "Mine 1"), "Space");
  await press(pageButton(page, "Show deactivated"), "Enter");

  await expect(row(page, cast.gone)).toBeVisible();
  await expect(row(page, cast.mine)).toBeVisible();
  await expect(row(page, cast.theirs)).toBeHidden();
  await expect(kind(page, "Mine 2")).toBeChecked();
});

test("Next moves to the next page of 25 by Enter, keeping focus, with the page in the address", async ({ page }) => {
  const prefix = await manyOn(page);

  await expect(rangeText(page, "1–25 of 31")).toBeVisible();
  await expect(row(page, aideName(prefix, FIRST))).toBeVisible();

  await press(pageButton(page, "Next"), "Enter");

  await expect(rangeText(page, "26–31 of 31")).toBeVisible();
  await expect(row(page, aideName(prefix, LAST))).toBeVisible();
  await expect(row(page, aideName(prefix, FIRST))).toBeHidden();
  await expect(pageButton(page, "Next")).toBeFocused();
  await expect(page).toHaveURL(/#\/people\?page=2$/u);
});

test("Previous moves back by Space, and Back returns to the page before", async ({ page }) => {
  await manyOn(page);
  await press(pageButton(page, "Next"), "Enter");
  await press(pageButton(page, "Previous"), "Space");

  await expect(rangeText(page, "1–25 of 31")).toBeVisible();
  await expect(page).toHaveURL(/#\/people$/u);

  await page.goBack();

  await expect(rangeText(page, "26–31 of 31")).toBeVisible();
});

test("a filter change goes back to page 1", async ({ page }) => {
  const prefix = await manyOn(page);
  await press(pageButton(page, "Next"), "Enter");

  await expect(page).toHaveURL(/#\/people\?page=2$/u);

  await inPane(page).getByRole("textbox", { exact: true, name: "Filter by name" }).fill(`${prefix}-aide`);

  await expect(rangeText(page, "1–25 of 30")).toBeVisible();
  await expect(page).toHaveURL(/#\/people$/u);
});
