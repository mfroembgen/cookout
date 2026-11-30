import { MarkdownCode } from "./markdown-code.tsx";
import { MarkdownLink } from "./markdown-link.tsx";
import { MarkdownMention } from "./markdown-mention.tsx";

const LINK = "a";

const MESSAGE_COMPONENTS = {
  [LINK]: MarkdownLink,
  code: MarkdownCode,
  h1: "strong",
  h2: "strong",
  h3: "strong",
  h4: "strong",
  h5: "strong",
  h6: "strong",
  span: MarkdownMention,
} as const;

export { MESSAGE_COMPONENTS };
