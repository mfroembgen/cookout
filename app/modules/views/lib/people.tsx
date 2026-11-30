import { Pane, PaneHeader } from "../../design-system/layout.tsx";
import { CreateAgentButton } from "./create-agent-button.tsx";
import type { Identities } from "../../composer/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import type { Keymap } from "../../keymap/index.ts";
import type { Layout } from "../../layout/index.ts";
import { PeopleRows } from "./people-rows.tsx";
import { PeopleToolbar } from "./people-toolbar.tsx";
import type { ReactNode } from "react";
import { usePeopleView } from "./use-people-view.ts";

const TEXT = { title: "People & agents" } as const;

interface PeopleProps {
  readonly identities: Identities;
  readonly keymap: Keymap;
  readonly layout: Layout;
  readonly me: IdentityName;
  readonly open: IdentityName | null;
  readonly page: number;
}

export function PeopleView(props: PeopleProps): ReactNode {
  const { me, open } = props;
  const view = usePeopleView({ identities: props.identities, layout: props.layout, me, open, page: props.page });
  return (
    <Pane>
      <PaneHeader description={`${String(view.listed)} identities`} sans title={TEXT.title}>
        <CreateAgentButton creation={props.identities.creation} />
      </PaneHeader>
      <PeopleToolbar
        controls={view.controls}
        counts={view.counts}
        filter={view.filter}
        kind={view.kind}
        showDeactivated={view.showDeactivated}
        shown={view.shown}
      />
      <PeopleRows
        keymap={props.keymap}
        listed={view.everyone}
        me={me}
        open={open}
        route={view.route}
        shown={view.shown.rows}
      />
    </Pane>
  );
}
