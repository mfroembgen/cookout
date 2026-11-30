import type { ChannelMessagesState, SubscriptionsState } from "../../board/index.ts";
import type { ChannelName } from "../../sdk/index.ts";
import type { ReactNode } from "react";
import { ScheduleCountLink } from "./schedule-count-link.tsx";
import { SubscriptionToggle } from "./subscription-toggle.tsx";
import { ThreadSortMenu } from "./thread-sort-menu.tsx";

interface ChannelHeaderControlsProps {
  readonly channel: ChannelName;
  readonly page: ChannelMessagesState;
  readonly subscribed: SubscriptionsState;
}

export function ChannelHeaderControls(props: ChannelHeaderControlsProps): ReactNode {
  const { page, subscribed } = props;
  return (
    <>
      {page.status === "loaded" && <ThreadSortMenu channel={props.channel} sort={page.sort} />}
      {subscribed.status === "loaded" && <SubscriptionToggle channel={props.channel} state={subscribed} />}
      <ScheduleCountLink channel={props.channel} />
    </>
  );
}
