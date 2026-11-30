import type { ReactNode } from "react";

interface DiffCodeProps {
  readonly text: string;
}

interface DiffLine {
  readonly at: number;
  readonly kind: string;
  readonly text: string;
}

const AFTER_LINE_BREAK = /(?<=\n)/u;
const CONTEXT = "context";
const START = 0;
const KINDS: readonly (readonly [string, string])[] = [
  ["+++", CONTEXT],
  ["---", CONTEXT],
  ["@@", "hunk"],
  ["+", "added"],
  ["-", "removed"],
];

function kindOf(line: string): string {
  const found = KINDS.find(([start]) => line.startsWith(start));
  if (typeof found !== "object") {
    return CONTEXT;
  }
  const [, kind] = found;
  return kind;
}

function linesOf(text: string): readonly DiffLine[] {
  const lines: DiffLine[] = [];
  let at = START;
  for (const line of text.split(AFTER_LINE_BREAK)) {
    lines.push({ at, kind: kindOf(line), text: line });
    at += line.length;
  }
  return lines;
}

export function DiffCode(props: DiffCodeProps): ReactNode {
  return (
    <code data-language="diff">
      {linesOf(props.text).map((line) => (
        <span data-diff={line.kind} key={line.at}>
          {line.text}
        </span>
      ))}
    </code>
  );
}
