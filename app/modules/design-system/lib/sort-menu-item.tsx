import { MENU_ITEM } from "./menu-style.ts";
import { RadioItem } from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import type { SortChoice } from "./sort-menu-parts.ts";
import { SortMenuMark } from "./sort-menu-mark.tsx";

interface SortMenuItemParts {
  readonly choice: SortChoice;
}

export function SortMenuItem(parts: SortMenuItemParts): ReactNode {
  return (
    <RadioItem asChild value={parts.choice.value}>
      <div className={`${MENU_ITEM} relative pl-7`}>
        <SortMenuMark />
        {parts.choice.label}
      </div>
    </RadioItem>
  );
}
