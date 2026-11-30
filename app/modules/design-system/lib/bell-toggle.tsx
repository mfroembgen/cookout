import { BellIcon } from "./bell-icon.tsx";
import { BellOffIcon } from "./bell-off-icon.tsx";
import type { BellToggleParts } from "./parts.ts";
import { ICON_BUTTON } from "./icon-button-style.ts";
import type { ReactNode } from "react";

export function BellToggle(parts: BellToggleParts): ReactNode {
  const { onClick } = parts;
  return (
    <button
      aria-label={parts.label}
      aria-pressed={parts.pressed}
      className={ICON_BUTTON}
      disabled={parts.disabled}
      onClick={onClick}
      title={parts.label}
      type="button"
    >
      {parts.pressed && <BellIcon />}
      {!parts.pressed && <BellOffIcon />}
    </button>
  );
}
