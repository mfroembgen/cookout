import type { Identity, IdentityName } from "../../sdk/index.ts";
import { NavList } from "../../design-system/layout.tsx";
import { PersonRow } from "./person-row.tsx";
import { ProfileLinks } from "./profile-links.tsx";
import type { ReactNode } from "react";
import type { Route } from "../../paths/index.ts";

const TEXT = { list: "Identities" } as const;

interface PeopleListProps {
  readonly shown: readonly Identity[];
  readonly me: IdentityName;
  readonly open: IdentityName | null;
  readonly route: Route;
  readonly tabbable: IdentityName | null;
}

export function PeopleList(props: PeopleListProps): ReactNode {
  const { me, open, tabbable } = props;
  return (
    <ProfileLinks route={props.route}>
      <NavList label={TEXT.list}>
        {props.shown.map((identity) => (
          <PersonRow
            identity={identity}
            key={identity.name}
            me={me}
            open={open}
            tabbable={identity.name === tabbable}
          />
        ))}
      </NavList>
    </ProfileLinks>
  );
}
