import { DiffCode } from "./diff-code.tsx";
import { HighlightedCode } from "./highlighted-code.tsx";
import type { ReactNode } from "react";
import { isLanguage } from "./code-grammars.ts";

interface MarkdownCodeProps {
  readonly className?: string | undefined;
  readonly children?: ReactNode | undefined;
  readonly "data-language"?: string | undefined;
  readonly "data-wrap"?: string | undefined;
}

function isText(child: unknown): child is string {
  return typeof child === "string";
}

export function MarkdownCode(props: MarkdownCodeProps): ReactNode {
  const language = props["data-language"] ?? "";
  const text = [props.children].filter((child) => isText(child)).join("");
  if (language === "diff") {
    return <DiffCode text={text} />;
  }
  if (!isLanguage(language)) {
    return (
      <code className={props.className} data-wrap={props["data-wrap"]}>
        {props.children}
      </code>
    );
  }
  return <HighlightedCode language={language} text={text} />;
}
