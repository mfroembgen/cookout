import type { CookoutEvent, MessageId } from "../../sdk/index.ts";
import {
  SORT,
  SORTS,
  feedShows,
  olderRepliedIn,
  repliedTo,
  sortButton,
  sortOpened,
  sortedBy,
} from "./thread-sorting.ts";
import { expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { MemoryStorage } from "../../testing/web.ts";
import type { Posted } from "./feed.ts";
import { inPane } from "./regions.ts";
import { memoryStorage } from "../../testing/web.ts";
import { postedIn } from "./feed.ts";
import { pressed } from "./menus.ts";
import { watched } from "./watched.ts";

type Checked = readonly (readonly [string, string | null])[];

async function sortsChecked(): Promise<Checked> {
  const button = await sortButton();
  pressed(() => button);
  const menu = await screen.findByRole("menu");
  const checked = SORTS.map(
    (sort) => [sort, within(menu).getByRole("menuitemradio", { name: sort }).getAttribute("aria-checked")] as const,
  );
  fireEvent.keyDown(menu, { key: "Escape" });
  return checked;
}

async function sortsInTurn(texts: readonly string[]): Promise<void> {
  await feedShows({ shown: ["Older.", "Newer."], texts });
  await sortedBy("Least recently active");
  await feedShows({ shown: ["Older.", "Newer."], texts });
  await sortedBy("Recently active");
  await feedShows({ shown: ["Newer.", "Older."], texts });
}

interface Reopening {
  readonly sorted: Posted;
  readonly storage: MemoryStorage;
  readonly texts: readonly string[];
}

async function sortsReopened({ sorted, storage, texts }: Reopening): Promise<Checked> {
  const closeFirst = await sortOpened({ ...sorted, storage });
  await sortedBy("Recently active");
  await feedShows({ shown: ["Newer.", "Older."], texts });
  closeFirst();
  const closeAgain = await sortOpened({ ...sorted, storage });
  await feedShows({ shown: ["Newer.", "Older."], texts });
  const again = await sortsChecked();
  closeAgain();
  return again;
}

interface LiveSort {
  readonly heard: ReturnType<typeof watched>["heard"];
  readonly close: () => Promise<void>;
}

async function liveSortOpened(posted: Posted): Promise<LiveSort> {
  const { heard, live, stream } = watched(posted.reader);
  const closePage = await sortOpened({ ...posted, live });
  const events = await stream;
  return {
    close: async () => {
      closePage();
      await events.close();
    },
    heard,
  };
}

function isMessage(id: MessageId): (event: CookoutEvent) => boolean {
  return (event) => event.type === "message" && event.message.id === id;
}

it("the Sort threads icon sits just before Subscribe in a channel's header, its menu checking Posted", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const posted = await postedIn({ channel: "web-sort-header", closed: [], texts: ["One."] });
  const close = await sortOpened(posted);
  const button = await sortButton();

  expect([
    button.getAttribute("title"),
    button.nextElementSibling === inPane().getByRole("button", { name: "Subscribed" }),
  ]).toStrictEqual([SORT, true]);
  await expect(sortsChecked()).resolves.toStrictEqual([
    ["Posted", "true"],
    ["Recently active", "false"],
    ["Least recently active", "false"],
  ]);

  close();
});

it("the menu sorts the threads by their latest activity, and a live reply moves its thread in Recently active", {
  timeout: 10_000,
}, async () => {
  expect.hasAssertions();

  const texts = ["Older.", "Newer."];
  const posted = await olderRepliedIn({ channel: "web-sort-order", texts });
  const { close, heard } = await liveSortOpened(posted);
  await sortsInTurn(texts);
  await heard(isMessage(await repliedTo({ posted, to: "Newer." })));

  await feedShows({ shown: ["Older.", "Newer."], texts });

  await expect(sortsChecked()).resolves.toContainEqual(["Recently active", "true"]);

  await close();
});

it("the chosen sort survives a reload in this browser, for that channel only", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  const texts = ["Older.", "Newer."];
  const sorted = await olderRepliedIn({ channel: "web-sort-kept", texts });
  const other = await olderRepliedIn({ channel: "web-sort-kept-other", texts });
  const storage = memoryStorage();
  const again = await sortsReopened({ sorted, storage, texts });
  const closeOther = await sortOpened({ channel: other.channel, reader: sorted.reader, storage });
  await feedShows({ shown: ["Older.", "Newer."], texts });

  expect([again, await sortsChecked()]).toStrictEqual([
    [
      ["Posted", "false"],
      ["Recently active", "true"],
      ["Least recently active", "false"],
    ],
    [
      ["Posted", "true"],
      ["Recently active", "false"],
      ["Least recently active", "false"],
    ],
  ]);

  closeOther();
});

it("closed threads still fold away, in runs that follow the sort", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  const texts = ["Done a.", "Open one.", "Done b."];
  const posted = await postedIn({ channel: "web-sort-folds", closed: ["Done a.", "Done b."], texts });
  await repliedTo({ posted, to: "Open one." });
  const close = await sortOpened(posted);
  await feedShows({ shown: ["<1 closed thread>", "Open one.", "<1 closed thread>"], texts });
  await sortedBy("Recently active");

  await feedShows({ shown: ["<2 closed threads>", "Open one."], texts });

  close();
});
