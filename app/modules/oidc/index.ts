import { isUserCode } from "../logins/index.ts";

const oidcStartPath = "/v1/oidc/start";
const oidcCallbackPath = "/v1/oidc/callback";
const oidcLabelMeta = "cookout-oidc-label";
const oidcStartMeta = "cookout-oidc-start";
const oidcReturn = "return";
const oidcError = "oidc-error";

const APPROVAL = /^#\/approve(?:-join)?(?:\/(?<code>[^/]+))?$/u;

function oidcReturnTo(hash: string): string {
  if (!APPROVAL.test(hash)) {
    return "";
  }
  const code = hash.replace(APPROVAL, "$<code>");
  if (code !== "" && !isUserCode(code)) {
    return "";
  }
  return hash;
}

export { oidcCallbackPath, oidcError, oidcLabelMeta, oidcReturn, oidcReturnTo, oidcStartMeta, oidcStartPath };
