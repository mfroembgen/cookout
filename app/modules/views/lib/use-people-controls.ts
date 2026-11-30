import type { KindChoice, Layout } from "../../layout/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import type { PeopleRoute } from "../../paths/index.ts";
import { hrefOf } from "../../paths/index.ts";
import { useCallback } from "react";

const FIRST_PAGE = 1;

interface Controlling {
  readonly layout: Layout;
  readonly open: IdentityName | null;
  readonly page: number;
}

interface PeopleControls {
  readonly handleEdit: (text: string) => void;
  readonly handleShow: (kind: KindChoice) => void;
  readonly handleToggle: () => void;
  readonly handleTurn: (page: number) => void;
}

interface Place {
  readonly open: IdentityName | null;
  readonly page: number;
}

function routeAt({ open, page }: Place): PeopleRoute {
  if (open === null) {
    return { name: "people", page };
  }
  return { identity: open, name: "profile", page };
}

export function usePeopleControls({ layout, open, page }: Controlling): PeopleControls {
  const handleTurn = useCallback(
    (at: number) => {
      globalThis.location.hash = hrefOf(routeAt({ open, page: at }));
    },
    [open],
  );
  const restart = useCallback(() => {
    if (page !== FIRST_PAGE) {
      handleTurn(FIRST_PAGE);
    }
  }, [page, handleTurn]);
  const handleEdit = useCallback(
    (text: string) => {
      layout.filterIdentities(text);
      restart();
    },
    [layout, restart],
  );
  const handleShow = useCallback(
    (kind: KindChoice) => {
      layout.showKind(kind);
      restart();
    },
    [layout, restart],
  );
  const handleToggle = useCallback(() => {
    layout.toggleDeactivated();
    restart();
  }, [layout, restart]);
  return { handleEdit, handleShow, handleToggle, handleTurn };
}

export { routeAt };
export type { PeopleControls };
