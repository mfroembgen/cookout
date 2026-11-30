import type { ActivityCursor, ChannelPageRequest, StoredPage } from "./messages.ts";
import { Array as Arr, Order, Predicate } from "effect";
import type { IsoTime } from "../../../time/index.ts";
import type { TopLevelMessage } from "../../../messages/index.ts";

type ActivityPageRequest = Extract<ChannelPageRequest, { readonly sort: "active" | "least-active" }>;

const AFTER = 1;
const ALL_IDS = Number.MAX_SAFE_INTEGER;

function activityOf(message: TopLevelMessage): IsoTime {
  return message.latestReplyAt ?? message.createdAt;
}

function keyOf(message: TopLevelMessage): ActivityCursor {
  return { activityAt: activityOf(message), id: message.id };
}

const leastActiveFirst: Order.Order<ActivityCursor> = Order.combine(
  Order.mapInput(Order.String, (key: ActivityCursor) => key.activityAt),
  Order.mapInput(Order.Number, (key: ActivityCursor) => key.id),
);

function orderOf({ sort }: ActivityPageRequest): Order.Order<ActivityCursor> {
  if (sort === "active") {
    return Order.flip(leastActiveFirst);
  }
  return leastActiveFirst;
}

function isPast(page: ActivityPageRequest): (message: TopLevelMessage) => boolean {
  const { after } = page;
  const order = orderOf(page);
  return (message) => Predicate.isUndefined(after) || order(keyOf(message), after) === AFTER;
}

interface ActivityPaging {
  readonly threads: readonly TopLevelMessage[];
  readonly page: ActivityPageRequest;
}

function activityPage({ page, threads }: ActivityPaging): StoredPage {
  const order = Order.mapInput(orderOf(page), keyOf);
  const past = Arr.filter(Arr.sort(threads, order), isPast(page));
  return { hasMore: past.length > page.limit, messages: Arr.reverse(Arr.take(past, page.limit)) };
}

function beforeOf(page: ChannelPageRequest): number {
  if ("before" in page && Predicate.isNotUndefined(page.before)) {
    return page.before;
  }
  return ALL_IDS;
}

export { type ActivityPageRequest, activityPage, beforeOf };
