import { ICON_BUTTON } from "./icon-button-style.ts";
import type { ReactNode } from "react";
import { SortIcon } from "./sort-icon.tsx";
import { Trigger } from "@radix-ui/react-dropdown-menu";

interface SortMenuButtonParts {
  readonly label: string;
}

export function SortMenuButton(parts: SortMenuButtonParts): ReactNode {
  return (
    <Trigger asChild>
      <button aria-label={parts.label} className={ICON_BUTTON} title={parts.label} type="button">
        <SortIcon />
      </button>
    </Trigger>
  );
}
