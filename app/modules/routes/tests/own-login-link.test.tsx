import { adminClient, anonymousClient, newIdentity, sessionOf } from "./identities.ts";
import { expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { CookoutClient } from "../../sdk/index.ts";
import { inProfile } from "./regions.ts";
import { loginLinkWebPath } from "../../logins/index.ts";
import { openAt } from "./render.tsx";
import { profileOpened } from "./view-opened.ts";

const SEND = "Send a login link";
const ONLY_IDENTITIES = ["listIdentities"] as const;

function secretOf(link: string): string {
  const [, secret = ""] = link.split(loginLinkWebPath);
  return secret;
}

interface Sent {
  readonly link: string;
  readonly warning: string;
}

async function ownLinkSent(client: CookoutClient, name: string): Promise<Sent> {
  const { answered, close } = await profileOpened({ client, name, waitingOn: ONLY_IDENTITIES });
  fireEvent.click(await inProfile().findByRole("button", { name: SEND }));
  await answered("createLoginLink");
  const { textContent: link } = await screen.findByLabelText("Login link");
  const { textContent: warning } = inProfile().getByText(/expires in 15 minutes/u);
  close();
  return { link, warning };
}

async function openedFresh(client: CookoutClient, link: string): Promise<unknown> {
  const session = sessionOf(anonymousClient());
  const closeFresh = openAt({ client, hash: `#/login-link/${secretOf(link)}`, session });
  await waitFor(() => {
    expect(globalThis.location.hash).toBe("#/inbox");
  });
  const loggedIn = session.snapshot();
  closeFresh();
  return loggedIn;
}

async function profileShown(client: CookoutClient, name: string): Promise<() => void> {
  const { close } = await profileOpened({ client, name, waitingOn: ONLY_IDENTITIES });
  await inProfile().findByRole("heading", { level: 3 });
  return close;
}

it("a person who isn't an admin sends themselves a login link from their own profile, warned not to post it, and it logs them into a fresh app", {
  timeout: 8000,
}, async () => {
  expect.hasAssertions();

  const person = await newIdentity({ kind: "human", name: "web-own-link-human" });
  const { link, warning } = await ownLinkSent(person.client, "web-own-link-human");
  const loggedIn = await openedFresh(person.client, link);

  expect(link).toContain("/#/login-link/cookout_");
  expect(warning).toMatch(
    /^It logs you in once and expires in 15 minutes, at .+\. Whoever opens it first is signed in as you, so don't post it on the board\. Copy it now: it isn't shown again\.$/u,
  );
  expect(loggedIn).toMatchObject({ identity: { name: "web-own-link-human" }, status: "logged-in" });
});

it("a person who isn't an admin sees no login link on another person's profile", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const viewer = await newIdentity({ kind: "human", name: "web-own-link-other-viewer" });
  await newIdentity({ kind: "human", name: "web-own-link-other-human" });
  const close = await profileShown(viewer.client, "web-own-link-other-human");

  expect(inProfile().queryByRole("button", { name: SEND })).toBeNull();

  close();
});

it("an admin's own profile offers a login link and nothing else from Manage", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const admin = await newIdentity({ kind: "human", name: "web-own-link-admin" });
  await adminClient().makeAdmin("web-own-link-admin");
  const close = await profileShown(admin.client, "web-own-link-admin");
  await inProfile().findByRole("button", { name: SEND });
  const others = ["Make admin", "Remove admin", "Deactivate", "Delete", "Transfer"].map((name) =>
    inProfile().queryByRole("button", { name }),
  );

  expect(others).toStrictEqual([null, null, null, null, null]);

  close();
});
