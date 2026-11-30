import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { ChannelPageQuerySchema } from "./channel-page-wire.ts";
import { Effect } from "effect";
import { ListMessagesResponseSchema } from "./wire.ts";
import { Messages } from "./service.ts";
import type { Route } from "../../../http/server.ts";
import { channelMessagesPath } from "../../index.ts";
import { knownThreadSort } from "./refusals.ts";

const ALL_ERRORS = { errors: "all" } as const;
const PATH_BASE = "http://cookout.invalid";

const pageRoute: Route<Messages> = {
  handle: (params) =>
    Effect.gen(function* channelPageRoute() {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const url = new URL(request.url, PATH_BASE);
      yield* knownThreadSort(url.searchParams.get("sort"));
      const search = HttpServerRequest.searchParamsFromURL(url);
      const query = yield* HttpServerRequest.schemaSearchParams(ChannelPageQuerySchema, ALL_ERRORS).pipe(
        Effect.provideService(HttpServerRequest.ParsedSearchParams, search),
      );
      const messages = yield* Messages;
      const page = yield* messages.page(String(params["name"]), query);
      return yield* HttpServerResponse.schemaJson(ListMessagesResponseSchema)(page);
    }),
  method: "GET",
  path: channelMessagesPath,
};

const pageRoutes = [pageRoute];

export { pageRoutes };
