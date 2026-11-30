import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { expect, test } from "@playwright/test";
import type { CookoutClient } from "../../../sdk/index.ts";
import { inPane } from "./regions.ts";
import { logInWithStream } from "./login.ts";
import { unique } from "./names.ts";

const NAME = "Scheduled messages";
const ONE = 1;

interface Opened {
  readonly channel: string;
  readonly client: CookoutClient;
}

function timer(page: Page, name: string): Locator {
  return inPane(page).getByRole("link", { exact: true, name });
}

async function opened(page: Page): Promise<Opened> {
  const channel = unique("browser-timer");
  const reader = await newIdentity({ kind: "human", name: unique("browser-timer-reader") });
  await adminClient().createChannel({ name: channel });
  await logInWithStream({ page, token: reader.token, url: `/#/channels/${channel}` });
  return { channel, client: reader.client };
}

async function counted(page: Page, count: number): Promise<void> {
  await expect(timer(page, `${NAME} (${String(count)})`)).toHaveText(String(count));
}

async function uncounted(page: Page): Promise<void> {
  await expect(timer(page, NAME)).toHaveText("");
}

test("the channel header's timer shows no count while nothing is scheduled", async ({ page }) => {
  await opened(page);

  await expect(timer(page, NAME)).toHaveAttribute("title", NAME);

  await uncounted(page);
});

test("the timer counts a Scheduled message while it will still post", async ({ page }) => {
  const { channel, client } = await opened(page);
  const { scheduledMessage } = await client.createScheduledMessage({
    channel,
    cron: "0 9 * * *",
    text: "Standup",
    timeZone: "UTC",
  });
  await counted(page, ONE);
  await client.pauseScheduledMessage(scheduledMessage.id);
  await uncounted(page);
  await client.resumeScheduledMessage(scheduledMessage.id);
  await counted(page, ONE);
  await client.deleteScheduledMessage(scheduledMessage.id);

  await uncounted(page);
});

test("the timer opens the channel's Scheduled messages page", async ({ page }) => {
  const { channel } = await opened(page);
  await timer(page, NAME).click();

  await expect(page).toHaveURL(new RegExp(`#/channels/${channel}/schedules$`, "u"));
  await expect(
    inPane(page).getByRole("heading", { exact: true, level: 1, name: `${NAME} in #${channel}` }),
  ).toBeVisible();
});
