import { channelList, subscribedChannels } from "../../board/index.ts";
import type { BoardState } from "../../board/index.ts";
import type { ChannelName } from "../../sdk/index.ts";

function listedNames(state: BoardState): readonly ChannelName[] {
  const channels = channelList(state);
  if (channels.status !== "loaded") {
    return [];
  }
  return channels.channels.map((channel) => channel.name).toSorted();
}

function subscribedNames(state: BoardState): readonly ChannelName[] {
  const subscriptions = subscribedChannels(state);
  if (subscriptions.status !== "loaded") {
    return [];
  }
  return subscriptions.channels;
}

function channelNamesOf(state: BoardState): readonly ChannelName[] {
  const listed = listedNames(state);
  const subscribed = new Set(subscribedNames(state));
  return [...listed.filter((name) => subscribed.has(name)), ...listed.filter((name) => !subscribed.has(name))];
}

export { channelNamesOf };
