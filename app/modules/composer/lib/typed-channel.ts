import type { ChannelName } from "../../sdk/index.ts";

const START = 0;
const HASH_SIGN = 1;

const typedChannel = /(?<!\S)#[a-z0-9-]*$/u;

interface Typed {
  readonly text: string;
  readonly caret: number;
}

interface Listed extends Typed {
  readonly names: readonly ChannelName[];
}

interface Chosen extends Typed {
  readonly name: string;
}

function channelsTyped({ caret, names, text }: Listed): readonly ChannelName[] {
  const found = typedChannel.exec(text.slice(START, caret));
  if (found === null) {
    return [];
  }
  const prefix = found[START].slice(HASH_SIGN);
  return names.filter((name) => name.startsWith(prefix));
}

function withChannel({ caret, name, text }: Chosen): Typed {
  const before = text.slice(START, caret).replace(typedChannel, "");
  const link = `#${name} `;
  return { caret: before.length + link.length, text: before + link + text.slice(caret) };
}

export { channelsTyped, withChannel };
