import type { CookoutClient, MessageId } from "../../sdk/index.ts";
import type { Live, MemoryStorage } from "../../testing/web.ts";
import { expect, vi } from "vitest";
import { feedOf, idOf, postedIn } from "./feed.ts";
import { fireEvent, screen } from "@testing-library/react";
import type { Posted } from "./feed.ts";
import { answering } from "./answering.ts";
import { inPane } from "./regions.ts";
import { memoryStorage } from "../../testing/web.ts";
import { openAt } from "./render.tsx";
import { pressed } from "./menus.ts";

const SORT = "Sort threads";
const SORTS = ["Posted", "Recently active", "Least recently active"] as const;

interface SortOpening {
  readonly channel: string;
  readonly reader: CookoutClient;
  readonly storage?: MemoryStorage;
  readonly live?: Live;
  readonly pageSize?: number;
}

async function sortOpened(opening: SortOpening): Promise<() => void> {
  const { channel, live, pageSize, reader, storage = memoryStorage() } = opening;
  const { answered, client } = answering(reader);
  const close = openAt({
    client,
    hash: `#/channels/${channel}`,
    storage,
    ...(live && { live }),
    ...(typeof pageSize === "number" && { pageSize }),
  });
  await answered("listMessages");
  return close;
}

async function sortButton(): Promise<HTMLElement> {
  const button = await inPane().findByRole("button", { name: SORT });
  return button;
}

async function sortedBy(sort: (typeof SORTS)[number]): Promise<void> {
  const button = await sortButton();
  pressed(() => button);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: sort }));
}

interface Showing {
  readonly texts: readonly string[];
  readonly shown: readonly string[];
}

async function feedShows({ shown, texts }: Showing): Promise<void> {
  await vi.waitFor(async () => {
    await expect(feedOf(texts)).resolves.toStrictEqual(shown);
  });
}

interface Replying {
  readonly posted: Posted;
  readonly to: string;
}

async function repliedTo({ posted, to }: Replying): Promise<MessageId> {
  const replyTo = idOf({ posted, text: to });
  const { message } = await posted.poster.createMessage({ channel: posted.channel, replyTo, text: `Re: ${to}` });
  return message.id;
}

interface Seeding {
  readonly channel: string;
  readonly texts: readonly string[];
}

async function olderRepliedIn({ channel, texts }: Seeding): Promise<Posted> {
  const posted = await postedIn({ channel, closed: [], texts });
  await repliedTo({ posted, to: "Older." });
  return posted;
}

export { type SortOpening, SORT, SORTS, feedShows, olderRepliedIn, repliedTo, sortButton, sortOpened, sortedBy };
