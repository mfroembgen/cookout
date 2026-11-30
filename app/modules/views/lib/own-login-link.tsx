import { ButtonRow } from "../../design-system/controls.tsx";
import type { IdentityActions } from "../../composer/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import { LoginLinkButton } from "./login-link-button.tsx";
import { LoginLinkShown } from "./login-link-shown.tsx";
import type { ReactNode } from "react";

interface OwnLoginLinkProps {
  readonly actions: IdentityActions;
  readonly name: IdentityName;
}

export function OwnLoginLink(props: OwnLoginLinkProps): ReactNode {
  const { actions } = props;
  return (
    <>
      <ButtonRow>
        <LoginLinkButton actions={actions} />
      </ButtonRow>
      <LoginLinkShown actions={actions} name={props.name} own />
    </>
  );
}
