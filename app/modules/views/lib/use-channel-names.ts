import { useMemo, useSyncExternalStore } from "react";
import type { BoardState } from "../../board/index.ts";
import { channelList } from "../../board/index.ts";
import { useBoardStore } from "./use-board.ts";

const BETWEEN = " ";

function joinedNames(state: BoardState): string {
  const channels = channelList(state);
  if (channels.status !== "loaded") {
    return "";
  }
  return channels.channels.map((channel) => channel.name).join(BETWEEN);
}

function namesIn(joined: string): readonly string[] {
  if (joined === "") {
    return [];
  }
  return joined.split(BETWEEN);
}

export function useChannelNames(): readonly string[] {
  const store = useBoardStore();
  const joined = useSyncExternalStore(store.subscribeShowing("channels"), () => joinedNames(store.snapshot()));
  return useMemo(() => namesIn(joined), [joined]);
}
