import type { DisplayToggles, Layout } from "../../layout/index.ts";
import { AppearanceSection } from "./appearance-section.tsx";
import type { Composer } from "../../composer/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import { PageSection } from "../../design-system/layout.tsx";
import type { ReactNode } from "react";
import type { SessionList } from "../../board/index.ts";
import { SessionsSection } from "./sessions-section.tsx";
import type { SettingsSection } from "../../paths/index.ts";
import { YouSection } from "./you-section.tsx";
import { hrefOf } from "../../paths/index.ts";

const TEXT = { appearance: "Appearance", session: "Sessions", you: "Account" } as const;

interface SettingsSectionsProps {
  readonly composer: Composer;
  readonly displayToggles: DisplayToggles;
  readonly layout: Layout;
  readonly me: IdentityName;
  readonly section: SettingsSection | null;
  readonly onLogOut: () => void;
  readonly sessionList: SessionList;
}

export function SettingsSections(props: SettingsSectionsProps): ReactNode {
  const { section } = props;
  return (
    <>
      <PageSection
        focused={section === "account"}
        href={hrefOf({ name: "settings", section: "account" })}
        label={TEXT.you}
      >
        <YouSection composer={props.composer} me={props.me} />
      </PageSection>
      <PageSection
        focused={section === "appearance"}
        href={hrefOf({ name: "settings", section: "appearance" })}
        label={TEXT.appearance}
      >
        <AppearanceSection displayToggles={props.displayToggles} layout={props.layout} />
      </PageSection>
      <PageSection
        focused={section === "session"}
        href={hrefOf({ name: "settings", section: "session" })}
        label={TEXT.session}
      >
        <SessionsSection onLogOut={props.onLogOut} sessionList={props.sessionList} />
      </PageSection>
    </>
  );
}
