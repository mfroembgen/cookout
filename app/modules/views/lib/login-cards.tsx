import { Alert, Muted } from "../../design-system/content.tsx";
import type { Session, SessionState, WebLoginState } from "../../board/index.ts";
import { Button } from "../../design-system/controls.tsx";
import { CardBody } from "../../design-system/layout.tsx";
import { OidcChoice } from "./oidc-choice.tsx";
import type { ReactNode } from "react";
import type { Refusal } from "../../sdk/index.ts";

const TEXT = {
  approve: "💻 Approve from another device",
  approveHow: "Use a browser or terminal where you're already logged in, and type the code we show you there.",
  ended: "Your login ended after 90 days unused. Log in again.",
  link: "Got a login link from an admin? Just open it.",
} as const;

const LOGIN_EXPIRED = "login_expired";

type Choosing = Exclude<WebLoginState, { readonly status: "waiting" | "expired" }>;

function refusalLine(refusal: Refusal): string {
  if (refusal.code === LOGIN_EXPIRED) {
    return TEXT.ended;
  }
  return `Couldn't log in (${refusal.code}): ${refusal.message}`;
}

interface LoginCardsProps {
  readonly session: Session;
  readonly shown: Choosing;
  readonly state: Extract<SessionState, { readonly status: "logged-out" }>;
}

export function LoginCards(props: LoginCardsProps): ReactNode {
  const { shown, state } = props;
  const handleApprove = props.session.webLogin.start;
  return (
    <>
      <OidcChoice />
      <CardBody>
        <Button disabled={shown.status === "starting"} focused onClick={handleApprove}>
          {TEXT.approve}
        </Button>
        <Muted>{TEXT.approveHow}</Muted>
        {shown.status === "refused" && (
          <Alert>{`Couldn't start a login (${shown.refusal.code}): ${shown.refusal.message}`}</Alert>
        )}
        {state.refusal !== null && <Alert>{refusalLine(state.refusal)}</Alert>}
      </CardBody>
      <CardBody>
        <Muted>{TEXT.link}</Muted>
      </CardBody>
    </>
  );
}
