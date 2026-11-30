import type { ChannelName, Identity, IdentityName } from "../../sdk/index.ts";
import { channelsTyped, withChannel } from "./typed-channel.ts";
import type { Command } from "./commands.ts";
import type { KeptText } from "./kept-text.ts";
import type { WebhookCommand } from "../../webhook-commands/index.ts";
import { inlineField } from "./schema-fields.ts";
import { isFeeder } from "../../identities/feeders.ts";
import { sameSnapshot } from "../../board/index.ts";
import { startingTyped } from "./commands.ts";

const NOTHING = 0;
const AT_SIGN = 1;
const ONE = 1;
const STEPS = { down: ONE, up: -ONE } as const;

const typedMention = /(?<![\w.@-])@ ?[a-z0-9-]*$/iu;

function membersFirst(matches: readonly Identity[], members: readonly IdentityName[]): readonly Identity[] {
  const named = new Map(matches.map((identity) => [identity.name, identity] as const));
  const first = members.flatMap((name) => named.get(name) ?? []);
  return [...first, ...matches.filter((identity) => !members.includes(identity.name))];
}

function startsWithTyped(identity: Identity, prefix: string): boolean {
  const displayName = identity.displayName ?? "";
  return identity.name.startsWith(prefix) || displayName.toLowerCase().startsWith(prefix);
}

function unmentionable(identity: Identity): boolean {
  return identity.deactivated === true || isFeeder(identity);
}

function suggestionsFor(sources: Sources, text: string, caret: number): readonly Identity[] {
  const found = typedMention.exec(text.slice(NOTHING, caret));
  if (found === null) {
    return [];
  }
  const [mention] = found;
  const prefix = mention.slice(AT_SIGN).trimStart().toLowerCase();
  const matches = sources
    .identities()
    .filter((identity) => !unmentionable(identity) && startsWithTyped(identity, prefix));
  return membersFirst(matches, sources.members());
}

interface DraftSnapshot {
  readonly text: string;
  readonly caret: number;
  readonly suggestions: readonly Identity[];
  readonly channels: readonly ChannelName[];
  readonly commands: readonly Command[];
  readonly webhookCommands: readonly WebhookCommand[];
  readonly webhookCommand: WebhookCommand | null;
  readonly highlighted: number;
  readonly returned: boolean;
  readonly dismissed: boolean;
  readonly focusRequests: number;
}

interface Sources {
  readonly identities: () => readonly Identity[];
  readonly commands: readonly Command[];
  readonly webhookCommands: () => readonly WebhookCommand[];
  readonly members: () => readonly IdentityName[];
  readonly channels: () => readonly ChannelName[];
}

const EMPTY = {
  caret: NOTHING,
  channels: [],
  commands: [],
  dismissed: false,
  focusRequests: NOTHING,
  highlighted: NOTHING,
  returned: false,
  suggestions: [],
  text: "",
  webhookCommand: null,
  webhookCommands: [],
};

type Typed = Pick<DraftSnapshot, "caret" | "text">;

function written(sources: Sources, previous: DraftSnapshot, typed: Typed): DraftSnapshot {
  const { caret, text } = typed;
  const webhookCommands = startingTyped({ listed: sources.webhookCommands(), text });
  const suggestions = suggestionsFor(sources, text, caret);
  return {
    caret,
    channels: channelsTyped({ caret, names: sources.channels(), text }),
    commands: startingTyped({ listed: sources.commands, text }),
    dismissed: false,
    focusRequests: previous.focusRequests,
    highlighted: NOTHING,
    returned: false,
    suggestions,
    text,
    webhookCommand: previous.webhookCommand,
    webhookCommands,
  };
}

function mentions(text: string, name: string): boolean {
  return new RegExp(`(?<![\\w.@-])@${name}(?![a-z0-9-])`, "u").test(text);
}

function repliedTo(sources: Sources, snapshot: DraftSnapshot, name: string | null): DraftSnapshot {
  const deactivated = sources.identities().some((identity) => identity.name === name && unmentionable(identity));
  let { text } = snapshot;
  if (name !== null && !deactivated && !mentions(text, name)) {
    text = `@${name} ${text}`;
  }
  const result = written(sources, snapshot, { caret: text.length, text });
  return { ...result, focusRequests: snapshot.focusRequests + ONE };
}

function mentioned(sources: Sources, snapshot: DraftSnapshot, name: string): DraftSnapshot {
  const before = snapshot.text.slice(NOTHING, snapshot.caret).replace(typedMention, "");
  const mention = `@${name} `;
  const text = before + mention + snapshot.text.slice(snapshot.caret);
  return written(sources, snapshot, { caret: before.length + mention.length, text });
}

function channelled(sources: Sources, snapshot: DraftSnapshot, name: string): DraftSnapshot {
  const { caret, text } = withChannel({ caret: snapshot.caret, name, text: snapshot.text });
  return written(sources, snapshot, { caret, text });
}

function opened(snapshot: DraftSnapshot, commands: readonly WebhookCommand[]): DraftSnapshot {
  let result = snapshot;
  for (const command of commands) {
    result = {
      ...EMPTY,
      caret: snapshot.caret,
      focusRequests: snapshot.focusRequests,
      text: snapshot.text,
      webhookCommand: command,
    };
  }
  return result;
}

function completedTo(sources: Sources, snapshot: DraftSnapshot, name: string): DraftSnapshot {
  const text = `/${name} `;
  return written(sources, snapshot, { caret: text.length, text });
}

function completed(sources: Sources, snapshot: DraftSnapshot, commands: readonly Command[]): DraftSnapshot {
  let result = snapshot;
  for (const command of commands) {
    result = completedTo(sources, snapshot, command.name);
  }
  return result;
}

function picked(sources: Sources, snapshot: DraftSnapshot, commands: readonly WebhookCommand[]): DraftSnapshot {
  let result = opened(snapshot, commands);
  for (const command of commands.filter((inline) => inlineField(inline.schema) !== null)) {
    result = completedTo(sources, snapshot, command.name);
  }
  return result;
}

function chosen(sources: Sources, snapshot: DraftSnapshot): DraftSnapshot {
  const at = snapshot.highlighted;
  const listed = snapshot.commands.length;
  if (at < listed) {
    return completed(sources, snapshot, snapshot.commands.slice(at, at + ONE));
  }
  let result = picked(sources, snapshot, snapshot.webhookCommands.slice(at - listed, at - listed + ONE));
  for (const identity of snapshot.suggestions.slice(at, at + ONE)) {
    result = mentioned(sources, snapshot, identity.name);
  }
  for (const name of snapshot.channels.slice(at, at + ONE)) {
    result = channelled(sources, snapshot, name);
  }
  return result;
}

function optionNames(snapshot: DraftSnapshot): readonly string[] {
  return [
    ...snapshot.commands.map((command) => `/${command.name}`),
    ...snapshot.webhookCommands.map((command) => command.name),
    ...snapshot.suggestions.map((identity) => identity.name),
    ...snapshot.channels.map((name) => `#${name}`),
  ];
}

function highlightMoved(snapshot: DraftSnapshot, direction: "down" | "up"): DraftSnapshot {
  const count = Math.max(ONE, optionNames(snapshot).length);
  return { ...snapshot, highlighted: (snapshot.highlighted + STEPS[direction] + count) % count };
}

function dismissed(snapshot: DraftSnapshot): DraftSnapshot {
  return {
    ...snapshot,
    channels: [],
    commands: [],
    dismissed: true,
    highlighted: NOTHING,
    suggestions: [],
    webhookCommands: [],
  };
}

function refreshed(sources: Sources, snapshot: DraftSnapshot): DraftSnapshot {
  if (snapshot.dismissed) {
    return snapshot;
  }
  const result = written(sources, snapshot, snapshot);
  const kept = optionNames(result).indexOf(optionNames(snapshot)[snapshot.highlighted] ?? "");
  return { ...result, highlighted: Math.max(NOTHING, kept), returned: snapshot.returned };
}

function unpicked(snapshot: DraftSnapshot): DraftSnapshot {
  return { ...dismissed(snapshot), returned: true, webhookCommand: null };
}

interface Changes {
  readonly written: (previous: DraftSnapshot, typed: Typed) => DraftSnapshot;
  readonly mentioned: (snapshot: DraftSnapshot, name: string) => DraftSnapshot;
  readonly channelled: (snapshot: DraftSnapshot, name: string) => DraftSnapshot;
  readonly picked: (snapshot: DraftSnapshot, name: string) => DraftSnapshot;
  readonly opened: (snapshot: DraftSnapshot, name: string) => DraftSnapshot;
  readonly completed: (snapshot: DraftSnapshot, name: string) => DraftSnapshot;
  readonly chosen: (snapshot: DraftSnapshot) => DraftSnapshot;
  readonly highlightMoved: (snapshot: DraftSnapshot, direction: "down" | "up") => DraftSnapshot;
  readonly dismissed: (snapshot: DraftSnapshot) => DraftSnapshot;
  readonly unpicked: (snapshot: DraftSnapshot) => DraftSnapshot;
  readonly repliedTo: (snapshot: DraftSnapshot, name: string | null) => DraftSnapshot;
  readonly refreshed: (snapshot: DraftSnapshot) => DraftSnapshot;
}

function changesFor(sources: Sources): Changes {
  return {
    channelled: (snapshot, name) => channelled(sources, snapshot, name),
    chosen: (snapshot) => chosen(sources, snapshot),
    completed: (snapshot, name) =>
      completed(
        sources,
        snapshot,
        snapshot.commands.filter((command) => command.name === name),
      ),
    dismissed,
    highlightMoved,
    mentioned: (snapshot, name) => mentioned(sources, snapshot, name),
    opened: (snapshot, name) =>
      opened(
        snapshot,
        sources.webhookCommands().filter((command) => command.name === name),
      ),
    picked: (snapshot, name) =>
      picked(
        sources,
        snapshot,
        snapshot.webhookCommands.filter((command) => command.name === name),
      ),
    refreshed: (snapshot) => refreshed(sources, snapshot),
    repliedTo: (snapshot, name) => repliedTo(sources, snapshot, name),
    unpicked,
    written: (previous, typed) => written(sources, previous, typed),
  };
}

interface DraftChanges {
  readonly current: () => DraftSnapshot;
  readonly change: (update: (snapshot: DraftSnapshot) => DraftSnapshot) => void;
}

interface Keeping {
  readonly kept: KeptText;
  readonly notify: () => void;
}

function restored(text: string): DraftSnapshot {
  return dismissed({ ...EMPTY, caret: text.length, text });
}

function draftChanges({ kept, notify }: Keeping): DraftChanges {
  let current: DraftSnapshot = restored(kept.text());
  return {
    change: (update) => {
      const next = update(current);
      if (next.text !== current.text) {
        kept.keep(next.text);
      }
      if (!sameSnapshot({ after: next, before: current })) {
        current = next;
        notify();
      }
    },
    current: () => current,
  };
}

export { type Changes, type DraftSnapshot, type Sources, EMPTY, changesFor, draftChanges };
export { type KeptText, keptTextIn } from "./kept-text.ts";
export type { BrowserStorage } from "../../browser-storage/index.ts";
export type { WebhookCommand } from "../../webhook-commands/index.ts";
export { type Command, type CommandRun, COMMANDS, channelWebhookCommands, commandRunIn } from "./commands.ts";
