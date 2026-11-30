import { useCallback, useId } from "react";
import type { ReactNode } from "react";
import type { SwitchFieldParts } from "./parts.ts";

function trackStyle(on: boolean): string {
  if (on) {
    return "border-foreground bg-foreground";
  }
  return "bg-muted";
}

function knobStyle(on: boolean): string {
  if (on) {
    return "translate-x-4 bg-background";
  }
  return "translate-x-0 bg-muted-foreground";
}

export function SwitchField(parts: SwitchFieldParts): ReactNode {
  const { on, onTurn, value } = parts;
  const control = useId();
  const label = `${control}-label`;
  const hint = `${control}-hint`;
  const handleClick = useCallback(() => {
    onTurn(value, !on);
  }, [on, onTurn, value]);
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex flex-col gap-0.5">
        <label className="text-sm font-medium" htmlFor={control} id={label}>
          {parts.label}
        </label>
        <span className="text-xs text-muted-foreground" id={hint}>
          {parts.hint}
        </span>
      </span>
      <button
        aria-checked={on}
        aria-describedby={hint}
        aria-labelledby={label}
        className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors focus-visible:ring-1 focus-visible:outline-none ${trackStyle(on)}`}
        id={control}
        onClick={handleClick}
        role="switch"
        type="button"
      >
        <span className={`size-3.5 rounded-full transition-transform ${knobStyle(on)}`} />
      </button>
    </div>
  );
}
