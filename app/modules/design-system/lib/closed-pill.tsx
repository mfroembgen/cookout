import type { ReactNode } from "react";

const TEXT = { closed: "Closed" } as const;

export function ClosedPill(): ReactNode {
  return (
    <span className="self-center rounded-full bg-muted-foreground px-1.5 py-px text-[11px] leading-tight font-medium text-background">
      {TEXT.closed}
    </span>
  );
}
