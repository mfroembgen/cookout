import { test as base, expect } from "@playwright/test";
import { createTestAgent, testClient } from "../../../testing/index.ts";
import { inPane } from "./regions.ts";
import { logIn } from "./login.ts";
import { newIdentity } from "./people.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";
import { walk } from "./walk.ts";

const test = base.extend(probeFixtures);

const APPROVE = "💻 Approve from another device";
const LOGIN_APPROVED = "Approved. Your terminal finishes logging in now; you can close this page.";
const JOIN_APPROVED = "Approved, with an idle expiry of 7d. The box finishes joining now; you can close this page.";

test("logging in by keyboard alone: Approve from another device has focus, Enter shows the code, and approving it lands on the page's heading", async ({
  page,
}) => {
  const { client } = await newIdentity({ kind: "human", name: unique("browser-walk-login") });
  await page.goto("/");
  const code = inPane(page).getByLabel("Code", { exact: true });

  await expect(inPane(page).getByRole("button", { exact: true, name: APPROVE })).toBeFocused();

  await walk({
    page,
    steps: [{ focused: inPane(page).getByRole("button", { exact: true, name: "Back" }), keys: "Enter", shows: [code] }],
  });
  await client.approveLogin((await code.textContent()) ?? "");

  await expect(inPane(page).getByRole("heading", { level: 1 })).toBeFocused();
});

test("approving a Login request by keyboard alone: type the code in the focused Code field, Enter, Tab to Approve, Enter", async ({
  baseURL,
  page,
}) => {
  const { token } = await newIdentity({ kind: "human", name: unique("browser-walk-approve") });
  const started = await testClient({ env: {}, url: baseURL ?? "" }).startLogin({ host: "walk-laptop" });
  await logIn({ page, token, url: "/#/approve" });
  const code = inPane(page).getByRole("textbox", { exact: true, name: "Code" });

  await expect(code).toBeFocused();

  await walk({
    page,
    steps: [
      { focused: code, keys: started.userCode, typed: true },
      { focused: code, keys: "Enter", shows: [inPane(page).getByText("From: walk-laptop", { exact: true })] },
      { focused: inPane(page).getByRole("button", { exact: true, name: "Show" }), keys: "Tab" },
      { focused: inPane(page).getByRole("button", { exact: true, name: "Approve" }), keys: "Tab" },
      {
        focused: inPane(page).getByRole("heading", { exact: true, level: 1, name: "Approve a device" }),
        keys: "Enter",
        shows: [inPane(page).getByText(LOGIN_APPROVED, { exact: true })],
      },
    ],
  });
});

test("approving an Agent join request by keyboard alone: the code, then the idle expiry, then Tab to Approve, landing on the page's heading", async ({
  baseURL,
  page,
}) => {
  const owner = unique("browser-walk-join");
  const human = await newIdentity({ kind: "human", name: owner });
  await createTestAgent({ by: human.client, name: `${owner}-agent` });
  const anonymous = testClient({ env: {}, url: baseURL ?? "" });
  const started = await anonymous.startAgentJoin({ as: `${owner}-agent`, host: "walk-box" });
  await logIn({ page, token: human.token, url: "/#/approve" });
  const code = inPane(page).getByRole("textbox", { exact: true, name: "Code" });
  const expiry = inPane(page).getByRole("textbox", { exact: true, name: "Idle expiry" });

  await expect(code).toBeFocused();

  await walk({
    page,
    steps: [
      { focused: code, keys: started.userCode, typed: true },
      { focused: code, keys: "Enter", shows: [inPane(page).getByText("From: walk-box", { exact: true })] },
      { focused: inPane(page).getByRole("button", { exact: true, name: "Show" }), keys: "Tab" },
      { focused: expiry, keys: "Tab" },
      { focused: expiry, keys: "ControlOrMeta+a" },
      { focused: expiry, keys: "7d", typed: true },
      { focused: inPane(page).getByRole("button", { exact: true, name: "Approve" }), keys: "Tab" },
      {
        focused: inPane(page).getByRole("heading", { exact: true, level: 1, name: "Approve a device" }),
        keys: "Enter",
        shows: [inPane(page).getByText(JOIN_APPROVED, { exact: true })],
      },
    ],
  });
});
