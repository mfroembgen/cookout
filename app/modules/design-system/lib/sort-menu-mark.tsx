import { CheckIcon } from "./check-icon.tsx";
import { ItemIndicator } from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";

export function SortMenuMark(): ReactNode {
  return (
    <span className="absolute left-2 flex items-center">
      <ItemIndicator>
        <CheckIcon />
      </ItemIndicator>
    </span>
  );
}
