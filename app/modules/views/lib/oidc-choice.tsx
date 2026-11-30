import { oidcError, oidcLabelMeta, oidcReturn, oidcReturnTo, oidcStartMeta } from "../../oidc/index.ts";
import { Alert } from "../../design-system/content.tsx";
import { CardBody } from "../../design-system/layout.tsx";
import type { ReactNode } from "react";

const TEXT = {
  failed: "Sign-in failed. Try again or approve this login from another device.",
  nameTaken: "That name already belongs to a Cookout identity. Ask an admin for a login link.",
} as const;

const LABEL_META = `meta[name="${oidcLabelMeta}"]`;
const START_META = `meta[name="${oidcStartMeta}"]`;
const LINK =
  "self-start rounded-md border bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90";

function startHref(start: string, hash: string): string {
  const back = oidcReturnTo(hash);
  if (back === "") {
    return start;
  }
  return `${start}?${oidcReturn}=${encodeURIComponent(back)}`;
}

function refusalMessage(status: string | null): string {
  if (status === "name-taken") {
    return TEXT.nameTaken;
  }
  return TEXT.failed;
}

export function OidcChoice(): ReactNode {
  const label = globalThis.document.querySelector<HTMLMetaElement>(LABEL_META);
  const start = globalThis.document.querySelector<HTMLMetaElement>(START_META);
  if (label === null || start === null) {
    return null;
  }
  const { hash, searchParams } = new URL(globalThis.location.href);
  const refused = searchParams.get(oidcError);
  return (
    <CardBody>
      <a
        className={LINK}
        href={startHref(start.content, hash)}
      >{`Sign in with ${decodeURIComponent(label.content)}`}</a>
      {refused !== null && <Alert>{refusalMessage(refused)}</Alert>}
    </CardBody>
  );
}
