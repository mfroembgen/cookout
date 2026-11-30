import type { Language } from "./code-grammars.ts";
import type { ReactNode } from "react";
import { useCodeTokens } from "./use-code-tokens.ts";

interface HighlightedCodeProps {
  readonly language: Language;
  readonly text: string;
}

export function HighlightedCode(props: HighlightedCodeProps): ReactNode {
  const tokens = useCodeTokens(props);
  if (tokens === null) {
    return <code data-language={props.language}>{props.text}</code>;
  }
  return (
    <code data-highlighted="" data-language={props.language}>
      {tokens.map((token) => (
        <span data-token={token.kind} key={token.at}>
          {token.content}
        </span>
      ))}
    </code>
  );
}
