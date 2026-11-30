import { Content } from "@radix-ui/react-dropdown-menu";
import { MENU } from "./menu-style.ts";
import type { ReactNode } from "react";
import type { SortChoicesParts } from "./sort-menu-parts.ts";
import { SortMenuChoices } from "./sort-menu-choices.tsx";

interface SortMenuContentParts extends SortChoicesParts {
  readonly onCloseAutoFocus: () => void;
}

export function SortMenuContent(parts: SortMenuContentParts): ReactNode {
  const handleCloseAutoFocus = parts.onCloseAutoFocus;
  const handleChoose = parts.onChoose;
  return (
    <Content align="end" asChild onCloseAutoFocus={handleCloseAutoFocus}>
      <div className={MENU}>
        <SortMenuChoices choices={parts.choices} onChoose={handleChoose} value={parts.value} />
      </div>
    </Content>
  );
}
