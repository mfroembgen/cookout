import { ICON_BUTTON } from "./icon-button-style.ts";
import { LandingContext } from "../../landing/index.ts";
import type { ReactNode } from "react";
import { TimerIcon } from "./timer-icon.tsx";
import type { TimerLinkParts } from "./timer-link-parts.ts";
import { useContext } from "react";

const NONE = 0;

export function TimerLink(parts: TimerLinkParts): ReactNode {
  const handleClick = useContext(LandingContext).askOnFollow;
  return (
    <a
      aria-label={parts.label}
      className={`${ICON_BUTTON} flex items-center gap-1`}
      href={parts.href}
      onClick={handleClick}
      title={parts.label}
    >
      <TimerIcon />
      {parts.count > NONE && <span className="pr-0.5 text-xs leading-4 tabular-nums">{parts.count}</span>}
    </a>
  );
}
