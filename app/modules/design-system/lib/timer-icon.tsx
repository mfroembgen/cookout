import { MenuIconFrame } from "./menu-icon-frame.tsx";
import type { ReactNode } from "react";

export function TimerIcon(): ReactNode {
  return (
    <MenuIconFrame>
      <circle cx="8" cy="9" r="5" />
      <path d="M8 6.5V9l1.5 1" />
      <path d="M6.5 1.75h3" />
      <path d="M8 1.75V4" />
    </MenuIconFrame>
  );
}
