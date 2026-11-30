import type { Identity, IdentityName } from "../../sdk/index.ts";
import type { KindChoice, Layout } from "../../layout/index.ts";
import { active, countsOf, named, ofKind, pageOf } from "./people-filters.ts";
import { routeAt, usePeopleControls } from "./use-people-controls.ts";
import type { Identities } from "../../composer/index.ts";
import type { PeopleControls } from "./use-people-controls.ts";
import type { PeoplePage } from "./people-filters.ts";
import type { PeopleRoute } from "../../paths/index.ts";
import { useSyncExternalStore } from "react";

interface Viewing {
  readonly identities: Identities;
  readonly layout: Layout;
  readonly me: IdentityName;
  readonly open: IdentityName | null;
  readonly page: number;
}

interface PeopleShown {
  readonly controls: PeopleControls;
  readonly counts: Readonly<Record<KindChoice, number>>;
  readonly everyone: readonly Identity[];
  readonly filter: string;
  readonly kind: KindChoice;
  readonly listed: number;
  readonly route: PeopleRoute;
  readonly showDeactivated: boolean;
  readonly shown: PeoplePage;
}

export function usePeopleView({ identities, layout, me, open, page }: Viewing): PeopleShown {
  const everyone = useSyncExternalStore(identities.subscribe, identities.snapshot);
  const state = useSyncExternalStore(layout.subscribe, layout.snapshot);
  const listed = active({ listed: everyone, showDeactivated: state.showDeactivated });
  const matching = named({ filter: state.identityFilter, listed });
  const shown = pageOf({ asked: page, shown: ofKind({ kind: state.identityKind, listed: matching, me }) });
  const controls = usePeopleControls({ layout, open, page });
  return {
    controls,
    counts: countsOf({ listed: matching, me }),
    everyone,
    filter: state.identityFilter,
    kind: state.identityKind,
    listed: listed.length,
    route: routeAt({ open, page: shown.page }),
    showDeactivated: state.showDeactivated,
    shown,
  };
}
