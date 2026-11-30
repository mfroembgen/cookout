import { RadioGroup } from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import type { SortChoicesParts } from "./sort-menu-parts.ts";
import { SortMenuItem } from "./sort-menu-item.tsx";

export function SortMenuChoices(parts: SortChoicesParts): ReactNode {
  const handleValueChange = parts.onChoose;
  return (
    <RadioGroup onValueChange={handleValueChange} value={parts.value}>
      {parts.choices.map((choice) => (
        <SortMenuItem choice={choice} key={choice.value} />
      ))}
    </RadioGroup>
  );
}
