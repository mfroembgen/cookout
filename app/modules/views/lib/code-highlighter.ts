import type { Grammar, HighlighterCore, ThemedToken } from "shiki/core";
import { createCssVariablesTheme, createHighlighterCore, tokenizeWithTheme } from "shiki/core";
import type { Language } from "./code-grammars.ts";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { grammarOf } from "./code-grammars.ts";

const THEME = "cookout";
const VARIABLE_PARTS = /^var\(--shiki-(?:token-)?|\)$/gu;
const LINE_BREAK = "\n";
const PLAIN = "foreground";
const START = 0;

type ShikiLine = readonly Readonly<Pick<ThemedToken, "color" | "content">>[];

interface CodeToken {
  readonly at: number;
  readonly content: string;
  readonly kind: string;
}

interface CodeRequest {
  readonly language: Language;
  readonly text: string;
}

const highlighter: Promise<HighlighterCore> = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  langs: [],
  themes: [createCssVariablesTheme({ name: THEME, variablePrefix: "--shiki-" })],
});

function kindOf(color: string | undefined): string {
  return String(color).replaceAll(VARIABLE_PARTS, "");
}

function placed(lines: readonly ShikiLine[]): readonly CodeToken[] {
  const tokens: CodeToken[] = [];
  let at = START;
  for (const [index, line] of lines.entries()) {
    if (index > START) {
      tokens.push({ at, content: LINE_BREAK, kind: PLAIN });
      at += LINE_BREAK.length;
    }
    for (const token of line) {
      tokens.push({ at, content: token.content, kind: kindOf(token.color) });
      at += token.content.length;
    }
  }
  return tokens;
}

interface LineResult {
  readonly stoppedEarly: boolean;
}

function plainLines(text: string): readonly ShikiLine[] {
  return text.split(LINE_BREAK).map((line) => [{ color: PLAIN, content: line }]);
}

function noticingStops<Line extends readonly unknown[], Result extends LineResult>(
  tokenizeLine: (...line: Line) => Result,
  noticeStop: () => void,
): (...line: Line) => Result {
  return (...line) => {
    const result = tokenizeLine(...line);
    if (result.stoppedEarly) {
      noticeStop();
    }
    return result;
  };
}

async function codeTokens({ language, text }: CodeRequest): Promise<readonly CodeToken[]> {
  const loaded = await highlighter;
  await loaded.loadLanguage(grammarOf(language));
  const grammar = loaded.getLanguage(language);
  function tokenizedInTime(): readonly ShikiLine[] | null {
    const { theme, colorMap } = loaded.setTheme(THEME);
    const stops: { stoppedEarly: boolean } = { stoppedEarly: false };
    const watched: Grammar = {
      name: grammar.name,
      tokenizeLine: grammar.tokenizeLine.bind(grammar),
      tokenizeLine2: noticingStops(grammar.tokenizeLine2.bind(grammar), () => {
        stops.stoppedEarly = true;
      }),
    };
    const lines = tokenizeWithTheme(text, watched, theme, colorMap, {});
    if (stops.stoppedEarly) {
      return null;
    }
    return lines;
  }
  const lines = tokenizedInTime() ?? tokenizedInTime();
  return placed(lines ?? plainLines(text));
}

export { codeTokens };
export type { CodeToken, CodeRequest };
