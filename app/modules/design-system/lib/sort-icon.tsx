import { MenuIconFrame } from "./menu-icon-frame.tsx";
import type { ReactNode } from "react";

export function SortIcon(): ReactNode {
  return (
    <MenuIconFrame>
      <path d="M5 3v10M2.75 10.75 5 13l2.25-2.25" />
      <path d="M11 13V3M8.75 5.25 11 3l2.25 2.25" />
    </MenuIconFrame>
  );
}
