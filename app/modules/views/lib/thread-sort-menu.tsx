import type { ChannelName, ThreadSort } from "../../sdk/index.ts";
import type { ReactNode } from "react";
import { SortMenu } from "../../design-system/controls.tsx";
import { threadSorts } from "../../messages/client.ts";
import { useBoardStore } from "./use-board.ts";
import { useCallback } from "react";

const TEXT = { sort: "Sort threads" } as const;

const SORTS = [
  { label: "Posted", value: "posted" },
  { label: "Recently active", value: "active" },
  { label: "Least recently active", value: "least-active" },
] as const;

interface ThreadSortMenuProps {
  readonly channel: ChannelName;
  readonly sort: ThreadSort;
}

function sortsOf(value: string): readonly ThreadSort[] {
  return threadSorts.filter((sort) => sort === value);
}

export function ThreadSortMenu(props: ThreadSortMenuProps): ReactNode {
  const { channel } = props;
  const { channelPages } = useBoardStore();
  const handleChoose = useCallback(
    (value: string) => {
      for (const sort of sortsOf(value)) {
        channelPages.sortThreads(channel, sort);
      }
    },
    [channel, channelPages],
  );
  return <SortMenu choices={SORTS} label={TEXT.sort} onChoose={handleChoose} value={props.sort} />;
}
