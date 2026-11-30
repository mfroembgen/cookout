interface SortChoice {
  readonly label: string;
  readonly value: string;
}

interface SortChoicesParts {
  readonly choices: readonly SortChoice[];
  readonly value: string;
  readonly onChoose: (value: string) => void;
}

interface SortMenuParts extends SortChoicesParts {
  readonly label: string;
}

export type { SortChoice, SortChoicesParts, SortMenuParts };
