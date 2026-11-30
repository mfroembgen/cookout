/**
 * Messages on the backend: the `Messages` service over `Storage`, and the
 * routes that post a message, get a thread from any message in it, page
 * back through a channel, search every channel by words and delete a message.
 * Deleting is a soft delete: its author may delete a message and an admin
 * anyone's, but an agent only its own; a top-level message takes its whole
 * thread with it. The rows stay in storage with when and by whom, and every
 * read leaves them out: the channel page and the thread (counting only live
 * replies), search, the open threads list, the Inbox, receipts, Reactions and
 * Attachments. `Messages` also publishes each message the moment
 * it is stored to an in-process hub, which `posted` subscribes to, for live
 * updates. The author's name and owner are copied onto each
 * message, so they survive the identity being deleted. Routes sit behind the
 * server's token gate.
 */
import {
  DeletedMessageResponseSchema,
  ListMessagesResponseSchema,
  MessageResponseSchema,
  ReactionsResponseSchema,
  SetThreadTitleRequestSchema,
  ThreadResponseSchema,
  TopLevelMessageResponseSchema,
} from "./lib/server/wire.ts";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { closedPath, messagePath, reactionPath, threadPath, titlePath } from "./index.ts";
import { listingResponseSchemas, listingRoutes } from "./lib/server/listings.ts";
import { Caller } from "../identities/server.ts";
import { Effect } from "effect";
import type { ListingNeeds } from "./lib/server/listings.ts";
import { Messages } from "./lib/server/service.ts";
import type { Route } from "../http/server.ts";
import { postRoutes } from "./lib/server/routes.ts";
import { threadIdOf } from "./lib/server/refusals.ts";

const ALL_ERRORS = { errors: "all" } as const;
const DIGITS = /^\d+$/u;

const threadRoute: Route<Messages> = {
  handle: (params) =>
    Effect.gen(function* getThreadRoute() {
      const id = yield* threadIdOf(String(params["id"]));
      const messages = yield* Messages;
      const thread = yield* messages.thread(id);
      return yield* HttpServerResponse.schemaJson(ThreadResponseSchema)(thread);
    }),
  method: "GET",
  path: threadPath,
  segments: { id: (segment) => DIGITS.test(segment) },
};

type ReactionChange = (messages: Messages["Service"]) => Messages["Service"]["react"];

function reactionRoute(method: "PUT" | "DELETE", change: ReactionChange): Route<Caller | Messages> {
  return {
    handle: (params) =>
      Effect.gen(function* reactionChangeRoute() {
        const id = yield* threadIdOf(String(params["id"]));
        const caller = yield* Caller;
        const messages = yield* Messages;
        const answer = yield* change(messages)(caller, id, String(params["reaction"]));
        return yield* HttpServerResponse.schemaJson(ReactionsResponseSchema)(answer);
      }),
    method,
    path: reactionPath,
    segments: { id: (segment) => DIGITS.test(segment) },
  };
}

const closeRoute: Route<Caller | Messages> = {
  handle: (params) =>
    Effect.gen(function* closeThreadRoute() {
      const id = yield* threadIdOf(String(params["id"]));
      const caller = yield* Caller;
      const messages = yield* Messages;
      const answer = yield* messages.closeThread(caller, id);
      return yield* HttpServerResponse.schemaJson(TopLevelMessageResponseSchema)(answer);
    }),
  method: "PUT",
  path: closedPath,
  segments: { id: (segment) => DIGITS.test(segment) },
};

const titleRoute: Route<Caller | Messages> = {
  handle: (params) =>
    Effect.gen(function* setThreadTitleRoute() {
      const id = yield* threadIdOf(String(params["id"]));
      const { title } = yield* HttpServerRequest.schemaBodyJson(SetThreadTitleRequestSchema, ALL_ERRORS);
      const caller = yield* Caller;
      const messages = yield* Messages;
      const answer = yield* messages.setThreadTitle(caller, id, title);
      return yield* HttpServerResponse.schemaJson(TopLevelMessageResponseSchema)(answer);
    }),
  method: "PUT",
  path: titlePath,
  segments: { id: (segment) => DIGITS.test(segment) },
};

const deleteRoute: Route<Caller | Messages> = {
  handle: (params) =>
    Effect.gen(function* deleteMessageRoute() {
      const id = yield* threadIdOf(String(params["id"]));
      const caller = yield* Caller;
      const messages = yield* Messages;
      const answer = yield* messages.deleteMessage(caller, id);
      return yield* HttpServerResponse.schemaJson(DeletedMessageResponseSchema)(answer);
    }),
  method: "DELETE",
  path: messagePath,
  segments: { id: (segment) => DIGITS.test(segment) },
};

const reopenRoute: Route<Messages> = {
  handle: (params) =>
    Effect.gen(function* reopenThreadRoute() {
      const id = yield* threadIdOf(String(params["id"]));
      const messages = yield* Messages;
      const answer = yield* messages.reopenThread(id);
      return yield* HttpServerResponse.schemaJson(TopLevelMessageResponseSchema)(answer);
    }),
  method: "DELETE",
  path: closedPath,
  segments: { id: (segment) => DIGITS.test(segment) },
};

export { Messages } from "./lib/server/service.ts";
export { messagesLayer } from "./lib/server/layer.ts";
export { ReadReceipts, readReceiptsLayer } from "./lib/server/read-receipts.ts";
export { Reactions, reactionCounter, reactionsLayer } from "./lib/server/reactions.ts";
export { messageNotFound } from "./lib/server/refusals.ts";

/** The Schemas of a message and its ID, for other modules' answers that hold messages. */
export {
  AuthorSchema,
  MessageIdSchema,
  MessageSchema,
  ScheduledMessageIdSchema,
  TextSchema,
  ReactionCountSchema,
  ReactionSchema,
  ReadReceiptSchema,
  TopLevelMessageSchema,
} from "./lib/server/wire.ts";

/** The Schema of a page query (`before` and `limit`), for other pages that follow a channel page's rules. */
export { ListMessagesQuerySchema as PageQuerySchema } from "./lib/server/wire.ts";

/**
 * The message routes, for the server's route list. They need `Caller`, which the token gate provides, `Messages`,
 * which `messagesLayer` provides, and `Storage`.
 */
export const messageRoutes: readonly Route<ListingNeeds>[] = [
  ...postRoutes,
  threadRoute,
  reactionRoute("PUT", (messages) => messages.react),
  reactionRoute("DELETE", (messages) => messages.unreact),
  closeRoute,
  titleRoute,
  reopenRoute,
  deleteRoute,
  ...listingRoutes,
];

/**
 * The response Schemas of the search route, for the SDK's generated validators. They are their own group, since the
 * answer's types live in the search module.
 */
export { searchResponseSchemas } from "./lib/server/listings.ts";

/** The response Schema of deleting a message, for the SDK's generated validators; its type lives in `client.ts`. */
export const messageDeleteResponseSchemas = { DeletedMessageResponse: DeletedMessageResponseSchema };

/** The response Schemas of the message routes, for the SDK's generated validators. */
export const messageResponseSchemas = {
  ListMessagesResponse: ListMessagesResponseSchema,
  MessageResponse: MessageResponseSchema,
  ReactionsResponse: ReactionsResponseSchema,
  ThreadResponse: ThreadResponseSchema,
  TopLevelMessageResponse: TopLevelMessageResponseSchema,
  ...listingResponseSchemas,
};
