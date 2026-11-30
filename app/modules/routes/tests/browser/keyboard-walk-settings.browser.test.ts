import type { Locator, Page } from "@playwright/test";
import type { Step } from "./walk.ts";
import { test as base } from "@playwright/test";
import { inPane } from "./regions.ts";
import { logIn } from "./login.ts";
import { newIdentity } from "./people.ts";
import { probeFixtures } from "./probe.ts";
import { unique } from "./names.ts";
import { walk } from "./walk.ts";

const test = base.extend(probeFixtures);

function link(page: Page, name: string): Locator {
  return inPane(page).getByRole("link", { exact: true, name });
}

function heading(page: Page, name: string): Locator {
  return inPane(page).getByRole("heading", { exact: true, level: 2, name });
}

function field(page: Page, name: string): Locator {
  return inPane(page).getByRole("textbox", { exact: true, name });
}

function button(page: Page, name: string): Locator {
  return inPane(page).getByRole("button", { exact: true, name });
}

function theme(page: Page, name: string): Locator {
  return inPane(page)
    .getByRole("radiogroup", { exact: true, name: "Theme" })
    .getByRole("radio", { checked: true, exact: true, name });
}

function sectionSteps(page: Page, name: string): readonly Step[] {
  return [
    { focused: heading(page, name), keys: "Enter" },
    { focused: link(page, name), keys: "Tab" },
  ];
}

function youSteps(page: Page): readonly Step[] {
  return [
    ...sectionSteps(page, "Account"),
    { focused: field(page, "Your display name"), keys: "Tab" },
    { focused: field(page, "Your display name"), keys: "Walker", typed: true },
    { focused: button(page, "Save"), keys: "Tab" },
    { focused: button(page, "Save"), keys: "Enter" },
    { focused: button(page, "Set avatar"), keys: "Tab" },
    { focused: button(page, "Send a login link"), keys: "Tab" },
    { focused: link(page, "Appearance"), keys: "Tab" },
  ];
}

function wrapCode(page: Page, checked: boolean): Locator {
  return inPane(page).getByRole("switch", { checked, exact: true, name: "Wrap code" });
}

function appearanceSteps(page: Page): readonly Step[] {
  const wrapped = page.locator("html[data-wrap-code]");
  return [
    ...sectionSteps(page, "Appearance"),
    { focused: theme(page, "System"), keys: "Tab" },
    { focused: theme(page, "Light"), keys: "ArrowRight", shows: [page.locator('html[data-theme="light"]')] },
    { focused: theme(page, "Dark"), keys: "ArrowRight", shows: [page.locator('html[data-theme="dark"]')] },
    { focused: theme(page, "Light"), keys: "ArrowLeft" },
    { focused: theme(page, "System"), keys: "ArrowLeft" },
    { focused: wrapCode(page, false), keys: "Tab" },
    { focused: wrapCode(page, true), keys: "Space", shows: [wrapped] },
    { focused: wrapCode(page, false), gone: [wrapped], keys: "Enter" },
  ];
}

const LINK_SESSION = -2;

function sessionSteps(page: Page): readonly Step[] {
  return [
    { focused: link(page, "Sessions"), keys: "Tab" },
    ...sectionSteps(page, "Sessions"),
    { focused: inPane(page).getByRole("button", { exact: true, name: "Revoke" }).nth(LINK_SESSION), keys: "Tab" },
    { focused: inPane(page).getByRole("button", { exact: true, name: "Revoke" }).last(), keys: "Tab" },
    { focused: button(page, "Log out"), keys: "Tab" },
    {
      focused: inPane(page).getByRole("button", { exact: true, name: "💻 Approve from another device" }),
      keys: "Enter",
    },
  ];
}

test("Settings by keyboard alone: each section, your display name, the theme choice, the Display toggles, and logging out", async ({
  page,
}) => {
  const me = unique("browser-walk-settings");
  const { token } = await newIdentity({ kind: "human", name: me });
  await logIn({ page, token, url: "/#/settings" });
  await link(page, "Account").focus();
  await walk({
    page,
    steps: [...youSteps(page), ...appearanceSteps(page), ...sessionSteps(page)],
  });
});
