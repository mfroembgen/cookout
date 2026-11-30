import { expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { inPane, inThread } from "./regions.ts";
import { openReading, readAtLast, replied, threadToRead } from "./reading.ts";
import type { HandFocus } from "../../testing/web.ts";
import type { HandReading } from "./hand-reading.ts";
import type { ReadChannel } from "./channel-reading.ts";
import type { ReadThread } from "./reading.ts";
import { channelToRead } from "./channel-reading.ts";
import { clockStopped } from "./clock.ts";
import { handReading } from "./hand-reading.ts";
import { openAt } from "./render.tsx";
import { settledCalls } from "../../testing/web.ts";
import { watched } from "./watched.ts";

const TWO = 2;
const THREE = 3;
const NONE = 0;
const JUST_SHORT = 1900;
const THE_REST = 100;
const READ_AFTER = 2000;
const A_SECOND = 1000;
const LATEST = "Unread two in Deploy at noon?";

interface Unfocusing {
  readonly how: string;
  readonly leave: Exclude<keyof HandFocus, "adapter">;
  readonly come: Exclude<keyof HandFocus, "adapter">;
}

const UNFOCUSINGS: readonly Unfocusing[] = [
  { come: "focus", how: "blurred", leave: "blur" },
  { come: "show", how: "hidden", leave: "hide" },
];

interface PanelOpened {
  readonly opened: Awaited<ReturnType<typeof openReading>>;
  readonly thread: ReadThread;
}

async function panelOpened(channel: string): Promise<PanelOpened> {
  const thread = await threadToRead(channel);
  const opened = await openReading({ hash: `#/channels/${channel}/threads/${String(thread.parent.id)}`, thread });
  await opened.answered("getThread");
  await inThread().findByText(LATEST);
  return { opened, thread };
}

async function topLevelUnread({ channel, reader }: ReadChannel): Promise<number> {
  const inbox = await reader.inbox();
  return inbox.items.filter((item) => item.channel.name === channel && item.message.kind === "top-level").length;
}

interface OpenedChannel extends Omit<HandReading, "reading"> {
  readonly news: ReadChannel;
  readonly close: () => Promise<void>;
}

async function channelOpened(channel: string): Promise<OpenedChannel> {
  const news = await channelToRead(channel);
  const { advance, page, reading } = handReading();
  const { live, stream } = watched(news.reader);
  clockStopped();
  const unmount = openAt({ client: news.reader, hash: `#/channels/${channel}`, live, reading });
  const events = await stream;
  await inPane().findByText("New two");
  return {
    advance,
    close: async () => {
      unmount();
      await events.close();
    },
    news,
    page,
  };
}

async function panelUnreadMeanwhile(opened: PanelOpened["opened"]): Promise<number> {
  opened.advance(READ_AFTER);
  await settledCalls();
  const count = await opened.unreadAfter(NONE);
  return count;
}

async function channelUnreadMeanwhile(opened: OpenedChannel): Promise<number> {
  opened.advance(READ_AFTER);
  await settledCalls();
  const count = await topLevelUnread(opened.news);
  return count;
}

interface Posting {
  readonly news: ReadChannel;
  readonly text: string;
}

async function postedLive({ news, text }: Posting): Promise<void> {
  await news.poster.createMessage({ channel: news.channel, text });
  await inPane().findByText(text);
}

it("a thread opened in the channel view is still unread at 1.9 s on screen and read at 2 s", {
  timeout: 8000,
}, async () => {
  expect.hasAssertions();

  const { opened } = await panelOpened("web-panel-read-rule");
  const atShort = await opened.unreadAfter(JUST_SHORT);

  expect([atShort, await opened.readAfter(THE_REST)]).toStrictEqual([TWO, NONE]);

  await opened.close();
});

it.each(UNFOCUSINGS)(
  "with the window $how an open thread panel reads nothing, and 2 s after it is back it does",
  { timeout: 8000 },
  async ({ come, how, leave }) => {
    expect.hasAssertions();

    const { opened } = await panelOpened(`web-panel-read-rule-${how}`);
    opened.page[leave]();
    const meanwhile = await panelUnreadMeanwhile(opened);
    opened.page[come]();

    expect([meanwhile, await opened.unreadAfter(A_SECOND), await opened.readAfter(A_SECOND)]).toStrictEqual([
      TWO,
      TWO,
      NONE,
    ]);

    await opened.close();
  },
);

it("a reply arriving live in an open thread while the window is blurred stays unread until 2 s after focus", {
  timeout: 8000,
}, async () => {
  expect.hasAssertions();

  const { opened, thread } = await panelOpened("web-panel-read-rule-live");
  opened.page.blur();
  await replied({ text: "Arrived live", thread });
  await inThread().findByText("Arrived live");
  const meanwhile = await panelUnreadMeanwhile(opened);
  opened.page.focus();

  expect([meanwhile, await opened.readAfter(READ_AFTER)]).toStrictEqual([THREE, NONE]);

  await opened.close();
});

it("replying in the thread panel reads the thread at once, though the window is blurred", {
  timeout: 8000,
}, async () => {
  expect.hasAssertions();

  const { opened, thread } = await panelOpened("web-panel-read-rule-reply");
  opened.page.blur();
  fireEvent.change(screen.getByRole("textbox", { name: "Reply" }), { target: { value: "On it" } });
  fireEvent.click(inThread().getByRole("button", { name: "Send" }));
  await inThread().findByText("On it");

  await expect(readAtLast(thread)).resolves.toBe(NONE);

  await opened.close();
});

it.each(UNFOCUSINGS)(
  "with the window $how an open channel reads nothing, and 2 s after it is back it does",
  { timeout: 8000 },
  async ({ come, how, leave }) => {
    expect.hasAssertions();

    const opened = await channelOpened(`web-channel-read-rule-${how}`);
    opened.page[leave]();
    const meanwhile = await channelUnreadMeanwhile(opened);
    opened.page[come]();
    opened.advance(JUST_SHORT);
    const atShort = await topLevelUnread(opened.news);
    opened.advance(THE_REST);

    await expect
      .poll(async () => {
        const count = await topLevelUnread(opened.news);
        return [meanwhile, atShort, count];
      })
      .toStrictEqual([TWO, TWO, NONE]);

    await opened.close();
  },
);

it("a post arriving live in an open channel while the window is blurred stays unread until 2 s after focus", {
  timeout: 8000,
}, async () => {
  expect.hasAssertions();

  const opened = await channelOpened("web-channel-read-rule-live");
  opened.page.blur();
  await postedLive({ news: opened.news, text: "New three" });
  const meanwhile = await channelUnreadMeanwhile(opened);
  opened.page.focus();
  opened.advance(READ_AFTER);

  await expect
    .poll(async () => {
      const count = await topLevelUnread(opened.news);
      return [meanwhile, count];
    })
    .toStrictEqual([THREE, NONE]);

  await opened.close();
});
