import { MenuIconFrame } from "./menu-icon-frame.tsx";
import type { ReactNode } from "react";

export function CheckIcon(): ReactNode {
  return (
    <MenuIconFrame>
      <path d="m3.5 8.5 3 3 6-6.5" />
    </MenuIconFrame>
  );
}
