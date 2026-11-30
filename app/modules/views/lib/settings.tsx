import type { DisplayToggles, Layout } from "../../layout/index.ts";
import { Page, Pane, PaneHeader } from "../../design-system/layout.tsx";
import type { Session, SessionList } from "../../board/index.ts";
import type { Composer } from "../../composer/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import type { ReactNode } from "react";
import type { SettingsSection } from "../../paths/index.ts";
import { SettingsSections } from "./settings-sections.tsx";
import { useSettingsLink } from "./use-settings-link.ts";

const TEXT = {
  description: "Your account, how the board looks and your sessions",
  title: "Settings",
} as const;

interface SettingsProps {
  readonly composer: Composer;
  readonly displayToggles: DisplayToggles;
  readonly layout: Layout;
  readonly me: IdentityName;
  readonly section: SettingsSection | null;
  readonly session: Session;
  readonly sessionList: SessionList;
}

export function SettingsView(props: SettingsProps): ReactNode {
  const handleLogOut = props.session.logOut;
  useSettingsLink(props.section);
  return (
    <Pane>
      <PaneHeader description={TEXT.description} sans title={TEXT.title} />
      <Page label={TEXT.title}>
        <SettingsSections
          composer={props.composer}
          displayToggles={props.displayToggles}
          layout={props.layout}
          me={props.me}
          section={props.section}
          onLogOut={handleLogOut}
          sessionList={props.sessionList}
        />
      </Page>
    </Pane>
  );
}
