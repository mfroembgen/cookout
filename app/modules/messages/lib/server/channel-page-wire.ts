import { ListMessagesQuerySchema, MessageIdSchema } from "./wire.ts";
import { Schema, SchemaTransformation, String as Str } from "effect";
import { IsoTimeSchema } from "../../../time/server.ts";

const SEPARATOR = "_";

const ActivityCursorSchema = Schema.Struct({ activityAt: IsoTimeSchema, id: MessageIdSchema });

type ActivityCursorParts = typeof ActivityCursorSchema.Encoded;

function activityCursorText({ activityAt, id }: ActivityCursorParts): string {
  return `${activityAt}${SEPARATOR}${String(id)}`;
}

const ActivityCursorFromString = Schema.String.pipe(
  Schema.decodeTo(
    ActivityCursorSchema,
    SchemaTransformation.transform({
      decode: (text: string) => {
        const [activityAt, id = ""] = Str.split(text, SEPARATOR);
        return { activityAt, id: Number(id) };
      },
      encode: activityCursorText,
    }),
  ),
);

const PostedPageQuerySchema = Schema.Struct({
  before: ListMessagesQuerySchema.fields.before,
  cursor: ListMessagesQuerySchema.fields.before,
  limit: ListMessagesQuerySchema.fields.limit,
  sort: Schema.optionalKey(Schema.Literal("posted")),
});

const ActivityPageQuerySchema = Schema.Struct({
  cursor: Schema.optionalKey(ActivityCursorFromString),
  limit: ListMessagesQuerySchema.fields.limit,
  sort: Schema.Literals(["active", "least-active"]),
});

const ChannelPageQuerySchema = Schema.Union([PostedPageQuerySchema, ActivityPageQuerySchema]);

type ChannelPageQuery = typeof ChannelPageQuerySchema.Type;

export { type ChannelPageQuery, ChannelPageQuerySchema, activityCursorText };
