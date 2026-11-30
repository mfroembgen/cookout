import { Button } from "../../design-system/controls.tsx";
import { Muted } from "../../design-system/content.tsx";
import type { PeoplePage } from "./people-filters.ts";
import type { ReactNode } from "react";
import { useCallback } from "react";

const TEXT = { next: "Next", previous: "Previous" } as const;
const STEP = 1;
const FIRST_PAGE = 1;

interface PeoplePagerProps {
  readonly shown: PeoplePage;
  readonly onTurn: (page: number) => void;
}

export function PeoplePager(props: PeoplePagerProps): ReactNode {
  const { onTurn, shown } = props;
  const handlePrevious = useCallback(() => {
    onTurn(shown.page - STEP);
  }, [onTurn, shown.page]);
  const handleNext = useCallback(() => {
    onTurn(shown.page + STEP);
  }, [onTurn, shown.page]);
  return (
    <>
      <Button onClick={handlePrevious} tone="quiet" unavailable={shown.page === FIRST_PAGE}>
        {TEXT.previous}
      </Button>
      <Muted>{shown.range}</Muted>
      <Button onClick={handleNext} tone="quiet" unavailable={shown.page === shown.pages}>
        {TEXT.next}
      </Button>
    </>
  );
}
