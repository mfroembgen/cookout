import type { Locator, Page } from "@playwright/test";
import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import type { Person } from "./people.ts";
import { logInWithStream } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const PAST_THE_RULE_MILLIS = 3000;
const WITHIN_MILLIS = 10_000;

interface Asked {
  readonly channel: string;
  readonly parent: number;
  readonly asker: Person;
  readonly answerer: Person;
}

async function asked(): Promise<Asked> {
  const channel = unique("browser-unfocused-read");
  await adminClient().createChannel({ name: channel });
  const asker = await newIdentity({ kind: "human", name: `${channel}-bob` });
  const answerer = await newIdentity({ kind: "human", name: `${channel}-ann` });
  const { message: parent } = await asker.client.createMessage({ channel, text: "Deploy at noon?" });
  await answerer.client.createMessage({ channel, replyTo: parent.id, text: "Noon works" });
  return { answerer, asker, channel, parent: parent.id };
}

function unreadReplies({ asker, parent }: Asked): () => Promise<readonly string[]> {
  return async () => {
    const { items } = await asker.client.inbox();
    return items
      .filter((item) => item.message.kind === "reply" && item.parent.id === parent)
      .map((item) => item.message.text);
  };
}

interface WindowFocus {
  readonly leave: () => Promise<void>;
}

async function realFocus(page: Page): Promise<WindowFocus> {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  return {
    leave: async () => {
      const { windowId } = await session.send("Browser.getWindowForTarget");
      await session.send("Browser.setWindowBounds", { bounds: { windowState: "minimized" }, windowId });
    },
  };
}

interface OpenThread {
  readonly thread: Asked;
  readonly focus: WindowFocus;
  readonly replies: Locator;
}

async function threadOpen(page: Page): Promise<OpenThread> {
  const thread = await asked();
  await logInWithStream({ page, token: thread.asker.token });
  await page.goto(`/#/channels/${thread.channel}/threads/${String(thread.parent)}`);
  const focus = await realFocus(page);
  return { focus, replies: page.getByRole("feed", { exact: true, name: "Replies" }), thread };
}

async function focusElsewhere(page: Page, focus: WindowFocus): Promise<Page> {
  const other = await page.context().newPage();
  await focus.leave();
  await other.bringToFront();
  return other;
}

test("a reply arriving in an open thread while a second window has focus stays unread until the thread's window is focused again", async ({
  page,
}) => {
  const { focus, replies, thread } = await threadOpen(page);

  await expect(replies).toContainText("Noon works");
  await expect.poll(unreadReplies(thread), { timeout: WITHIN_MILLIS }).toStrictEqual([]);

  const other = await focusElsewhere(page, focus);
  await thread.answerer.client.createMessage({ channel: thread.channel, replyTo: thread.parent, text: "Or at one?" });

  await expect(replies).toContainText("Or at one?");

  await other.waitForTimeout(PAST_THE_RULE_MILLIS);

  await expect.poll(unreadReplies(thread)).toStrictEqual(["Or at one?"]);

  await page.bringToFront();

  await expect.poll(unreadReplies(thread), { timeout: WITHIN_MILLIS }).toStrictEqual([]);
});
