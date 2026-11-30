import type { DisplayToggleName, DisplayToggles } from "../../layout/index.ts";
import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { SwitchField } from "../../design-system/controls.tsx";
import { displayToggles } from "../../layout/index.ts";

interface DisplayToggleListProps {
  readonly displayToggles: DisplayToggles;
}

function namesOf(value: string): readonly DisplayToggleName[] {
  return displayToggles.filter((toggle) => toggle.name === value).map((toggle) => toggle.name);
}

export function DisplayToggleList(props: DisplayToggleListProps): ReactNode {
  const store = props.displayToggles;
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  const handleTurn = useCallback(
    (value: string, on: boolean) => {
      for (const name of namesOf(value)) {
        store.turn(name, on);
      }
    },
    [store],
  );
  return (
    <div className="flex flex-col gap-3">
      {displayToggles.map((toggle) => (
        <SwitchField
          hint={toggle.hint}
          key={toggle.name}
          label={toggle.label}
          on={state[toggle.name]}
          onTurn={handleTurn}
          value={toggle.name}
        />
      ))}
    </div>
  );
}
