import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import type { MessageId } from "../../../sdk/index.ts";
import { inPane } from "./regions.ts";
import { logInWithStream } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const FADED = "0.45";
const FULL = "1";
const CLOSED = "Closed";
const CLOSED_TITLE = "Snack rota";
const OPEN_TITLE = "Salad rota";
const FOLD = "1 closed thread";
const PERCENT = 100;

const TEXTS = {
  closedPlain: "Who brings the ice?",
  closedTitled: "Who brings the crisps?",
  openPlain: "Who brings the buns?",
  openTitled: "Who brings the salad?",
} as const;

async function threadOf(channel: string, text: string): Promise<MessageId> {
  const { message } = await adminClient().createMessage({ channel, text });
  await adminClient().createMessage({ channel, replyTo: message.id, text: `Re: ${text}` });
  return message.id;
}

interface Threads {
  readonly closedPlain: MessageId;
  readonly closedTitled: MessageId;
  readonly openTitled: MessageId;
}

async function titledAndClosed(threads: Threads): Promise<void> {
  await adminClient().setThreadTitle(threads.openTitled, OPEN_TITLE);
  await adminClient().setThreadTitle(threads.closedTitled, CLOSED_TITLE);
  await adminClient().closeThread(threads.closedPlain);
  await adminClient().closeThread(threads.closedTitled);
}

async function seeded(channel: string): Promise<string> {
  const reader = await newIdentity({ kind: "human", name: `${channel}-reader` });
  await adminClient().createChannel({ name: channel });
  await threadOf(channel, TEXTS.openPlain);
  const closedPlain = await threadOf(channel, TEXTS.closedPlain);
  const openTitled = await threadOf(channel, TEXTS.openTitled);
  const closedTitled = await threadOf(channel, TEXTS.closedTitled);
  await titledAndClosed({ closedPlain, closedTitled, openTitled });
  return reader.token;
}

function rowOf(page: Page, text: string): Locator {
  return inPane(page)
    .getByRole("feed", { exact: true, name: "Messages" })
    .getByRole("article")
    .filter({ has: page.getByText(text, { exact: true }) });
}

async function opacityOf(element: Locator): Promise<string> {
  await expect(element).toBeVisible();

  const opacity = await element.evaluate((shown: unknown) => {
    let product = 1;
    if (!(shown instanceof Element)) {
      return product;
    }
    let at: Element | null = shown;
    while (at !== null && at.tagName !== "ARTICLE") {
      product *= Number(globalThis.getComputedStyle(at).opacity);
      at = at.parentElement;
    }
    return product;
  });
  return String(Math.round(opacity * PERCENT) / PERCENT);
}

interface Looks {
  readonly avatar: string;
  readonly name: string;
  readonly text: string;
  readonly replies: string;
}

async function looksOf(page: Page, text: string): Promise<Looks> {
  const row = rowOf(page, text);
  return {
    avatar: await opacityOf(row.getByTestId("avatar")),
    name: await opacityOf(row.getByRole("link", { exact: true, name: "admin" })),
    replies: await opacityOf(row.getByText("1 reply", { exact: true })),
    text: await opacityOf(row.getByText(text, { exact: true })),
  };
}

function allAt(opacity: string): Looks {
  return { avatar: opacity, name: opacity, replies: opacity, text: opacity };
}

const CLOSED_LOOKS: Looks = { avatar: FADED, name: FULL, replies: FULL, text: FULL };

async function unfolded(page: Page): Promise<void> {
  const channel = unique("browser-closed-thread-row");
  const token = await seeded(channel);
  await logInWithStream({ page, token });
  await page.goto(`/#/channels/${channel}`);
  const folds = inPane(page).getByRole("button", { exact: true, name: FOLD });

  await expect(rowOf(page, TEXTS.openTitled)).toBeVisible();

  await folds.first().click();

  await expect(rowOf(page, TEXTS.closedPlain)).toBeVisible();

  await folds.first().click();

  await expect(rowOf(page, TEXTS.closedTitled)).toBeVisible();
}

test("a closed untitled thread's row fades only its avatar, keeps its name, text and reply line at full strength and shows a Closed pill", async ({
  page,
}) => {
  await unfolded(page);

  expect(await looksOf(page, TEXTS.closedPlain)).toStrictEqual(CLOSED_LOOKS);
  expect(await opacityOf(rowOf(page, TEXTS.closedPlain).getByText(CLOSED, { exact: true }))).toBe(FULL);
});

test("a closed titled thread's row keeps its title at full strength, fades only its avatar and shows a Closed pill", async ({
  page,
}) => {
  await unfolded(page);
  const row = rowOf(page, TEXTS.closedTitled);

  expect(await looksOf(page, TEXTS.closedTitled)).toStrictEqual(CLOSED_LOOKS);
  expect(await opacityOf(row.getByRole("heading", { exact: true, name: CLOSED_TITLE }))).toBe(FULL);
  expect(await opacityOf(row.getByText(CLOSED, { exact: true }))).toBe(FULL);
});

test("an open thread's row, untitled or titled, is at full strength with no Closed pill", async ({ page }) => {
  await unfolded(page);
  const titled = rowOf(page, TEXTS.openTitled);

  expect(await looksOf(page, TEXTS.openPlain)).toStrictEqual(allAt(FULL));
  expect(await looksOf(page, TEXTS.openTitled)).toStrictEqual(allAt(FULL));
  expect(await opacityOf(titled.getByRole("heading", { exact: true, name: OPEN_TITLE }))).toBe(FULL);
  await expect(rowOf(page, TEXTS.openPlain).getByText(CLOSED, { exact: true })).toBeHidden();
  await expect(titled.getByText(CLOSED, { exact: true })).toBeHidden();
});
