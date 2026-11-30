import { Portal, Root } from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { SortMenuButton } from "./sort-menu-button.tsx";
import { SortMenuContent } from "./sort-menu-content.tsx";
import type { SortMenuParts } from "./sort-menu-parts.ts";
import { useFocusReturn } from "./use-focus-return.ts";

export function SortMenu(parts: SortMenuParts): ReactNode {
  const menu = useFocusReturn();
  const handleOpenChange = menu.onOpenChange;
  const handleReturned = menu.onReturned;
  const handleChoose = parts.onChoose;
  return (
    <Root onOpenChange={handleOpenChange} open={menu.open}>
      <SortMenuButton label={parts.label} />
      <Portal>
        <SortMenuContent
          choices={parts.choices}
          onChoose={handleChoose}
          onCloseAutoFocus={handleReturned}
          value={parts.value}
        />
      </Portal>
    </Root>
  );
}
