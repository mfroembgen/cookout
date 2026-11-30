import type { LanguageRegistration } from "shiki/core";

interface Grammar {
  readonly default: LanguageRegistration[];
}

type LoadGrammar = () => Promise<Grammar>;

const GRAMMARS = {
  css: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/css.mjs");
    return grammar;
  },
  html: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/html.mjs");
    return grammar;
  },
  javascript: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/javascript.mjs");
    return grammar;
  },
  json: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/json.mjs");
    return grammar;
  },
  jsx: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/jsx.mjs");
    return grammar;
  },
  markdown: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/markdown.mjs");
    return grammar;
  },
  python: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/python.mjs");
    return grammar;
  },
  shellscript: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/shellscript.mjs");
    return grammar;
  },
  sql: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/sql.mjs");
    return grammar;
  },
  tsx: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/tsx.mjs");
    return grammar;
  },
  typescript: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/typescript.mjs");
    return grammar;
  },
  yaml: async (): Promise<Grammar> => {
    const grammar: Grammar = await import("shiki/dist/langs/yaml.mjs");
    return grammar;
  },
} satisfies Readonly<Record<string, LoadGrammar>>;

type Language = keyof typeof GRAMMARS;

function isLanguage(name: string): name is Language {
  return Object.hasOwn(GRAMMARS, name);
}

function grammarOf(language: Language): LoadGrammar {
  return GRAMMARS[language];
}

export { grammarOf, isLanguage };
export type { Language };
