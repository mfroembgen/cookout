import { adminClient, newIdentity } from "./people.ts";
import { test as base, expect } from "@playwright/test";
import { inPane, sidebarLink } from "./regions.ts";
import { logIn, sessionTokenOf } from "./login.ts";
import { probeFixtures } from "./probe.ts";
import { testClient } from "../../../testing/index.ts";
import { unique } from "./names.ts";

const test = base.extend(probeFixtures);

const APPROVE = "💻 Approve from another device";

test("a logged-in person sees the channel list and opens a channel", async ({ page }) => {
  await adminClient().createChannel({ description: "Where the browser test lands.", name: unique("browser-lobby") });
  await adminClient().createMessage({ channel: unique("browser-lobby"), text: "Welcome in" });

  const { token } = await newIdentity({ kind: "human", name: unique("browser-human") });
  await logIn({ page, token });
  await sidebarLink({ label: `#${unique("browser-lobby")}`, page }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`#${unique("browser-lobby")}`);
  await expect(page.getByRole("feed", { exact: true, name: "Messages" }).getByRole("article")).toContainText([
    "Welcome in",
  ]);
});

test("the session cookie keeps a human logged in across a reload", async ({ page }) => {
  await adminClient().createChannel({ name: unique("browser-reload") });

  const { token } = await newIdentity({ kind: "human", name: unique("browser-reloader") });
  await logIn({ page, token });

  await expect(sidebarLink({ label: `#${unique("browser-reload")}`, page })).toBeVisible();

  await page.reload();

  await expect(sidebarLink({ label: `#${unique("browser-reload")}`, page })).toBeVisible();
});

test("a human logs out from Settings by keyboard, lands on the login page's Approve from another device, and the old session stays ended", async ({
  page,
}) => {
  const { token } = await newIdentity({ kind: "human", name: unique("browser-leaver") });
  await logIn({ page, token, url: "/#/settings/session" });
  const logOut = inPane(page).getByRole("button", { exact: true, name: "Log out" });
  await logOut.focus();
  const sessionToken = await sessionTokenOf(page);
  await page.keyboard.press("Enter");

  await expect(inPane(page).getByRole("button", { exact: true, name: APPROVE })).toBeFocused();

  await page.reload();

  await expect(inPane(page).getByRole("button", { exact: true, name: APPROVE })).toBeVisible();
  await expect(testClient({ token: sessionToken }).whoami()).rejects.toMatchObject({
    code: "token_unknown",
  });
});
