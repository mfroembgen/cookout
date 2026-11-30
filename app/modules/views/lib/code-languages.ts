const LANGUAGES: Readonly<Record<string, string>> = {
  bash: "shellscript",
  cjs: "javascript",
  css: "css",
  diff: "diff",
  htm: "html",
  html: "html",
  javascript: "javascript",
  js: "javascript",
  json: "json",
  jsx: "jsx",
  markdown: "markdown",
  md: "markdown",
  mjs: "javascript",
  patch: "diff",
  py: "python",
  python: "python",
  sh: "shellscript",
  shell: "shellscript",
  shellscript: "shellscript",
  sql: "sql",
  ts: "typescript",
  tsx: "tsx",
  typescript: "typescript",
  yaml: "yaml",
  yml: "yaml",
  zsh: "shellscript",
};

export function knownLanguage(lang: string): string | null {
  return LANGUAGES[lang] ?? null;
}
