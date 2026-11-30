import { expect, it, onTestFinished } from "vitest";
import { oidcLabelMeta, oidcStartMeta } from "../../oidc/index.ts";
import { alertSaying } from "./alerts.ts";
import { anonymousClient } from "./identities.ts";
import { inPane } from "./regions.ts";
import { openAt } from "./render.tsx";

const signIn = "Sign in with Google";
const startUrl = "https://board.example.test/v1/oidc/start";
const variants = [
  {
    error: "name-taken",
    hash: "#/approve",
    href: `${startUrl}?return=%23%2Fapprove`,
    message: "That name already belongs to a Cookout identity.",
  },
  {
    error: "failed",
    hash: "#/approve/not-a-code",
    href: startUrl,
    message: "Sign-in failed.",
  },
] as const;

function metaTag(name: string, content: string): HTMLMetaElement {
  const meta = globalThis.document.createElement("meta");
  meta.name = name;
  meta.content = content;
  return meta;
}

function showLoginWithGoogle(error: string, hash: string): () => void {
  const original = globalThis.location.href;
  const meta = metaTag(oidcLabelMeta, "Google");
  const start = metaTag(oidcStartMeta, startUrl);
  globalThis.document.head.append(meta, start);
  onTestFinished(() => {
    meta.remove();
    start.remove();
    globalThis.history.replaceState(null, "", original);
  });
  globalThis.history.replaceState(null, "", `/?oidc-error=${error}`);
  return openAt({ client: anonymousClient(), hash });
}

it.each(variants)(
  "the Google sign-in shows the $error refusal and keeps a valid return address",
  { timeout: 5000 },
  async ({ error, hash, href, message }) => {
    expect.hasAssertions();

    const close = showLoginWithGoogle(error, hash);
    const action = await inPane().findByRole("link", { name: signIn });
    const refusal = await alertSaying(message);

    expect(action.getAttribute("href")).toBe(href);
    expect(refusal.textContent).toContain(message);

    close();
  },
);
