import type {
  ChannelName,
  CookoutClient,
  ListMessagesQuery,
  MessageId,
  ThreadSort,
  TopLevelMessage,
} from "../../sdk/index.ts";
import { NOTHING_DELETED, withDeletedKept } from "./message-deletions.ts";
import { withEntry, withFresh } from "./messages-table.ts";
import type { Held } from "./messages-held.ts";
import { LOADING } from "./message-states.ts";
import type { MessagesHeld } from "./messages-table.ts";
import type { PageLoaded } from "./message-states.ts";
import type { ThreadSorts } from "./thread-order.ts";
import { failure } from "./failure.ts";
import { newestSince } from "./newest-page.ts";

const NONE = 0;

type PagesClient = Pick<CookoutClient, "ack" | "callCommand" | "createMessage" | "listMessages">;

interface PageAt {
  readonly held: Held;
  readonly client: PagesClient;
  readonly name: ChannelName;
  readonly pageSize: number;
  readonly sorts: ThreadSorts;
}

interface Page {
  readonly hasMore: boolean;
  readonly messages: readonly TopLevelMessage[];
}

interface SortedPage extends Page {
  readonly cursor: string | null;
}

type PageChange = (page: PageLoaded) => PageLoaded;

interface PageOps {
  readonly loaded: () => PageLoaded | null;
  readonly update: (change: PageChange) => void;
  readonly changed: (change: PageChange) => (held: MessagesHeld) => MessagesHeld;
  readonly ack: (id: MessageId) => Promise<void>;
  readonly loadNewest: () => Promise<void>;
  readonly reloadNewest: () => Promise<void>;
  readonly loadOlder: () => Promise<void>;
}

function idsOf(messages: readonly TopLevelMessage[]): readonly MessageId[] {
  return messages.map((message) => message.id);
}

function loadedIn(held: MessagesHeld, name: ChannelName): PageLoaded | null {
  const page = held.pages.get(name) ?? LOADING;
  if (page.status !== "loaded") {
    return null;
  }
  return page;
}

function firstQuery(at: PageAt): ListMessagesQuery {
  const sort = at.sorts.sortOf(at.name);
  if (sort === "posted") {
    return { limit: at.pageSize };
  }
  return { limit: at.pageSize, sort };
}

function firstPage(page: SortedPage, sort: ThreadSort): PageLoaded {
  return {
    call: { status: "idle" },
    callData: "",
    cursor: page.cursor,
    deleted: NOTHING_DELETED,
    expanded: new Map(),
    hasMore: page.hasMore,
    ids: idsOf(page.messages),
    older: { status: "idle" },
    post: { status: "idle" },
    read: { status: "none" },
    readIn: sort,
    sort,
    status: "loaded",
  };
}

interface SortedRead {
  readonly read: SortedPage;
  readonly sort: ThreadSort;
}

function withSortedFirst(page: PageLoaded, { read, sort }: SortedRead): PageLoaded {
  const ids = withDeletedKept({ before: page.ids, deleted: page.deleted, read: idsOf(read.messages) });
  return { ...page, cursor: read.cursor, hasMore: read.hasMore, ids, older: { status: "idle" }, readIn: sort, sort };
}

function withNewest(page: PageLoaded, read: Page): PageLoaded {
  const oldest = Math.min(...read.messages.map((message) => message.id));
  const kept = page.ids.filter((id) => id < oldest);
  const ids = withDeletedKept({ before: page.ids, deleted: page.deleted, read: [...kept, ...idsOf(read.messages)] });
  if (kept.length === NONE) {
    return { ...page, hasMore: read.hasMore, ids };
  }
  return { ...page, ids };
}

function changedIn(at: PageAt): PageOps["changed"] {
  return (change) => (held) => {
    const page = loadedIn(held, at.name);
    if (page === null) {
      return held;
    }
    return { ...held, pages: withEntry({ key: at.name, map: held.pages, value: change(page) }) };
  };
}

function acking(at: PageAt, update: PageOps["update"]): PageOps["ack"] {
  return async (id) => {
    update((page) => ({ ...page, read: { status: "acking" } }));
    try {
      const { readPosition } = await at.client.ack(id);
      update((page) => ({ ...page, read: { readPosition, status: "acked" } }));
    } catch (error: unknown) {
      update((page) => ({ ...page, read: failure(error) }));
    }
  };
}

interface Base {
  readonly at: PageAt;
  readonly loaded: PageOps["loaded"];
  readonly update: PageOps["update"];
  readonly changed: PageOps["changed"];
  readonly ack: PageOps["ack"];
}

function failedIn(at: PageAt, error: unknown): void {
  const held = at.held.current();
  at.held.put({ ...held, pages: withEntry({ key: at.name, map: held.pages, value: failure(error) }) });
}

async function loadNewestOf(base: Base): Promise<void> {
  const { at } = base;
  try {
    await at.held.readInto({
      change: (held, read) => ({
        ...withFresh({ fresh: read, held }),
        pages: withEntry({ key: at.name, map: held.pages, value: firstPage(read, at.sorts.sortOf(at.name)) }),
      }),
      request: async () => {
        const read = await at.client.listMessages(at.name, firstQuery(at));
        return read;
      },
    });
  } catch (error: unknown) {
    failedIn(at, error);
  }
}

async function reloadSortedOf(base: Base): Promise<void> {
  const { at } = base;
  try {
    await at.held.readInto({
      change: (held, read) =>
        base.changed((loaded) => withSortedFirst(loaded, { read, sort: at.sorts.sortOf(at.name) }))(
          withFresh({ fresh: read, held }),
        ),
      request: async () => {
        const read = await at.client.listMessages(at.name, firstQuery(at));
        return read;
      },
    });
  } catch (error: unknown) {
    failedIn(at, error);
  }
}

async function reloadPostedOf(base: Base, shown: PageLoaded): Promise<void> {
  const { at } = base;
  try {
    await at.held.readInto({
      change: (held, read) => base.changed((loaded) => withNewest(loaded, read))(withFresh({ fresh: read, held })),
      request: async () => {
        const read = await newestSince({ ...at, shown: shown.ids });
        return read;
      },
    });
  } catch (error: unknown) {
    base.update((page) => ({ ...page, read: failure(error) }));
  }
}

async function reloadNewestOf(base: Base): Promise<void> {
  const shown = base.loaded();
  if (shown === null) {
    await loadNewestOf(base);
    return;
  }
  if (shown.sort !== "posted" || shown.readIn !== "posted") {
    await reloadSortedOf(base);
    return;
  }
  await reloadPostedOf(base, shown);
}

function olderQuery(at: PageAt, shown: PageLoaded | null): ListMessagesQuery | null {
  if (shown === null || !shown.hasMore) {
    return null;
  }
  const { cursor, ids, readIn } = shown;
  if (readIn === "posted") {
    return { before: Math.min(...ids), limit: at.pageSize };
  }
  return { limit: at.pageSize, sort: readIn, ...(cursor !== null && { cursor }) };
}

async function loadOlderOf(base: Base): Promise<void> {
  const { at } = base;
  const query = olderQuery(at, base.loaded());
  if (query === null) {
    return;
  }
  base.update((page) => ({ ...page, older: { status: "loading" } }));
  try {
    await at.held.readInto({
      change: (held, read) =>
        base.changed((page) => ({
          ...page,
          cursor: read.cursor,
          hasMore: read.hasMore,
          ids: [...idsOf(read.messages), ...page.ids],
          older: { status: "idle" },
        }))(withFresh({ fresh: read, held })),
      request: async () => {
        const read = await at.client.listMessages(at.name, query);
        return read;
      },
    });
  } catch (error: unknown) {
    base.update((page) => ({ ...page, older: failure(error) }));
  }
}

function pageOps(at: PageAt): PageOps {
  function loaded(): PageLoaded | null {
    return loadedIn(at.held.current(), at.name);
  }
  const changed = changedIn(at);
  function update(change: PageChange): void {
    const held = at.held.current();
    const next = changed(change)(held);
    at.held.put(next);
  }
  const base: Base = { ack: acking(at, update), at, changed, loaded, update };
  return {
    ...base,
    loadNewest: async () => {
      await loadNewestOf(base);
    },
    loadOlder: async () => {
      await loadOlderOf(base);
    },
    reloadNewest: async () => {
      await reloadNewestOf(base);
    },
  };
}

export { type PageAt, type PageOps, type PagesClient, pageOps };
