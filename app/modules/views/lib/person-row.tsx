import type { Identity, IdentityName } from "../../sdk/index.ts";
import { IdentityRow } from "../../design-system/content.tsx";
import { IdentityTags } from "./identity-tags.tsx";
import type { ReactNode } from "react";
import { noteOf as deactivatedNote } from "./use-author.ts";
import { kindOf } from "./kind-of.ts";
import { memo } from "react";
import { usePresence } from "./use-presence.ts";
import { useProfileHref } from "./profile-base.ts";

const TEXT = { agent: "Agent", you: "(you)" } as const;

interface PersonRowProps {
  readonly identity: Identity;
  readonly me: IdentityName;
  readonly open: IdentityName | null;
  readonly tabbable: boolean;
}

function noteOf(identity: Identity, me: IdentityName): string | null {
  if (identity.name === me) {
    return TEXT.you;
  }
  return deactivatedNote(identity);
}

function detailOf(identity: Identity, me: IdentityName): string {
  if (identity.kind === "agent" && identity.owner === me) {
    return TEXT.agent;
  }
  return kindOf(identity);
}

function PersonRowView(props: PersonRowProps): ReactNode {
  const { identity } = props;
  const profileOf = useProfileHref();
  return (
    <IdentityRow
      active={identity.name === props.open}
      agent={identity.kind === "agent"}
      detail={detailOf(identity, props.me)}
      displayName={identity.displayName ?? null}
      href={profileOf(identity.name)}
      name={identity.name}
      note={noteOf(identity, props.me)}
      presence={usePresence(identity.name)}
      tabbable={props.tabbable}
    >
      <IdentityTags identity={identity} />
    </IdentityRow>
  );
}

export const PersonRow = memo(PersonRowView);
