import type { ChannelName, InboxItem, MessageId } from "../../sdk/index.ts";
import type { Newest, Reader, ReaderSources, Reading, Unread } from "../../unread/index.ts";
import { channelRead, useBoardStore } from "./use-board.ts";
import type { BoardStore } from "../../board/index.ts";
import { useSyncExternalStore } from "react";

const FIRST = 0;

interface FeedReading {
  readonly unread: Unread;
  readonly reading: Reading;
  readonly channel: ChannelName;
  readonly me: string;
}

interface Sources extends Omit<FeedReading, "reading"> {
  readonly store: BoardStore;
}

function firstOf(items: readonly InboxItem[]): MessageId | null {
  return items.map((item) => item.message.id).at(FIRST) ?? null;
}

function readerSources({ channel, me, store, unread }: Sources): ReaderSources {
  const page = channelRead({ name: channel, store });
  const selection = unread.selection({ channel, thread: null });
  return {
    ack: (id) => {
      store.channelPages.ack(channel, id);
    },
    firstUnread: () => firstOf(selection.snapshot().items),
    markUnread: unread.markUnread,
    newest: (): Newest | null => {
      const state = page.snapshot();
      if (state.status !== "loaded") {
        return null;
      }
      let newest: Newest | null = null;
      for (const message of state.messages) {
        if (newest === null || message.id > newest.id) {
          newest = { id: message.id, mine: message.author.name === me };
        }
      }
      return newest;
    },
    subscribe: page.subscribe,
    subscribeToUnread: selection.subscribe,
  };
}

function useChannelFeedReader({ reading, ...sources }: FeedReading): Reader {
  const store = useBoardStore();
  const reader = reading.reader(`feed/${sources.channel}`, readerSources({ ...sources, store }));
  useSyncExternalStore(reader.subscribe, reader.snapshot);
  return reader;
}

export { useChannelFeedReader };
