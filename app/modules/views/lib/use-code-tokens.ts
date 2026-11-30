import type { CodeRequest, CodeToken } from "./code-highlighter.ts";
import { useEffect, useState } from "react";

interface Highlighted extends CodeRequest {
  readonly tokens: readonly CodeToken[];
}

type Show = (highlighted: Highlighted) => void;

let highlighting = Promise.resolve();

async function highlightAfter(previous: Promise<void>, request: CodeRequest, show: Show): Promise<void> {
  await previous;
  const { codeTokens } = await import("./code-highlighter.ts");
  show({ ...request, tokens: await codeTokens(request) });
}

function useCodeTokens(request: CodeRequest): readonly CodeToken[] | null {
  const { language, text } = request;
  const [highlighted, setHighlighted] = useState<Highlighted | null>(null);
  useEffect(() => {
    highlighting = highlightAfter(highlighting, { language, text }, setHighlighted);
  }, [language, text]);
  if (highlighted === null || highlighted.language !== language || highlighted.text !== text) {
    return null;
  }
  return highlighted.tokens;
}

export { useCodeTokens };
