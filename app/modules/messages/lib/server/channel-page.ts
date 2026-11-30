import { Array as Arr, Effect, Option, Predicate } from "effect";
import type { ChannelPageRequest, Storage, StorageUnavailable, StoredPage } from "../../../storage/server.ts";
import type { ListMessagesResponse, TopLevelMessage } from "../../index.ts";
import type { ChannelPageQuery } from "./channel-page-wire.ts";
import type { Refusal } from "./refusals.ts";
import { activityCursorText } from "./channel-page-wire.ts";
import { channelNotFound } from "../../../channels/server.ts";
import { isChannelName } from "../../../channels/index.ts";
import { pageSize } from "../../index.ts";
import { shownPage } from "./reactions.ts";

type ActivityQuery = Extract<ChannelPageQuery, { readonly sort: "active" | "least-active" }>;
type PostedQuery = Exclude<ChannelPageQuery, ActivityQuery>;

type ChannelPage = (
  channel: string,
  query: ChannelPageQuery,
) => Effect.Effect<ListMessagesResponse, Refusal | StorageUnavailable>;

function isActivityQuery(query: ChannelPageQuery): query is ActivityQuery {
  return query.sort === "active" || query.sort === "least-active";
}

function activityRequest({ cursor, sort }: ActivityQuery, limit: number): ChannelPageRequest {
  if (Predicate.isUndefined(cursor)) {
    return { limit, sort };
  }
  return { after: cursor, limit, sort };
}

function postedRequest(query: PostedQuery, limit: number): ChannelPageRequest {
  const before = query.cursor ?? query.before;
  if (Predicate.isUndefined(before)) {
    return { limit };
  }
  return { before, limit };
}

function pageRequest(query: ChannelPageQuery): ChannelPageRequest {
  const limit = query.limit ?? pageSize.default;
  if (isActivityQuery(query)) {
    return activityRequest(query, limit);
  }
  return postedRequest(query, limit);
}

function cursorText(page: ChannelPageRequest, { createdAt, id, latestReplyAt }: TopLevelMessage): string {
  if (page.sort === "active" || page.sort === "least-active") {
    return activityCursorText({ activityAt: latestReplyAt ?? createdAt, id });
  }
  return String(id);
}

function cursorOf(page: ChannelPageRequest, { hasMore, messages }: StoredPage): string | null {
  const first = Arr.head(messages);
  if (!hasMore || Option.isNone(first)) {
    return null;
  }
  return cursorText(page, first.value);
}

function pageWith(storage: Storage["Service"]): ChannelPage {
  return (channel, query) =>
    Effect.gen(function* pageChannel() {
      if (!isChannelName(channel)) {
        return yield* Effect.fail(channelNotFound(channel));
      }
      const request = pageRequest(query);
      const page = yield* storage.listChannelMessages(channel, request);
      if (Predicate.isUndefined(page)) {
        return yield* Effect.fail(channelNotFound(channel));
      }
      const shown = yield* shownPage({ shown: page, storage });
      return { ...shown, cursor: cursorOf(request, page) };
    });
}

export type { ChannelPageQuery } from "./channel-page-wire.ts";
export { pageWith };
