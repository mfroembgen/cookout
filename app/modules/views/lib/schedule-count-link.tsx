import type { ChannelName } from "../../sdk/index.ts";
import type { ListedSchedules } from "../../board/index.ts";
import type { ReactNode } from "react";
import { TimerLink } from "../../design-system/controls.tsx";
import { hrefOf } from "../../paths/index.ts";
import { useChannelSchedules } from "./use-board.ts";

const NONE = 0;

const TEXT = { schedules: "Scheduled messages" } as const;

interface ScheduleCountLinkProps {
  readonly channel: ChannelName;
}

function stillPosting(listed: ListedSchedules): number {
  if (listed.status !== "loaded") {
    return NONE;
  }
  return listed.schedules.filter((schedule) => schedule.status === "active").length;
}

function labelOf(count: number): string {
  if (count === NONE) {
    return TEXT.schedules;
  }
  return `${TEXT.schedules} (${String(count)})`;
}

export function ScheduleCountLink(props: ScheduleCountLinkProps): ReactNode {
  const { channel } = props;
  const count = stillPosting(useChannelSchedules(channel));
  return (
    <TimerLink count={count} href={hrefOf({ channel, name: "schedules", selected: null })} label={labelOf(count)} />
  );
}
