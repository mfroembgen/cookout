import { adminClient, newIdentity } from "./identities.ts";
import { expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { inSettings, inSidebar } from "./regions.ts";
import { openAt } from "./render.tsx";

async function openSettings(): Promise<void> {
  fireEvent.click(await inSidebar().findByRole("link", { name: "Settings" }));
  await inSettings().findByRole("heading", { level: 2, name: "Appearance" });
}

function chosenTheme(): readonly string[] {
  return ["System", "Light", "Dark"].filter((name) => screen.queryByRole("radio", { checked: true, name }) !== null);
}

function themeSet(): string | null {
  return globalThis.document.documentElement.dataset["theme"] ?? null;
}

function sectionHeadings(): readonly string[] {
  const headings: string[] = [];
  for (const heading of inSettings().getAllByRole("heading", { level: 2 })) {
    headings.push(heading.textContent);
  }
  return headings;
}

async function chooseLightThenLeave(): Promise<readonly [readonly string[], string | null]> {
  const close = openAt({ client: adminClient(), hash: "#/" });
  await openSettings();
  const before = chosenTheme();
  fireEvent.click(screen.getByRole("radio", { name: "Light" }));
  const applied = themeSet();
  close();
  return [before, applied];
}

it("the sidebar's Settings link opens the settings page, with a heading for each section", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const close = openAt({ client: adminClient(), hash: "#/" });
  await openSettings();

  expect([
    globalThis.location.hash,
    inSidebar().getByRole("link", { name: "Settings" }).getAttribute("aria-current"),
    screen.getByRole("heading", { level: 1, name: "Settings" }).textContent,
    sectionHeadings(),
    inSidebar().queryByRole("button", { name: "Settings" }),
  ]).toStrictEqual(["#/settings", "page", "Settings", ["Account", "Appearance", "Sessions"], null]);

  close();
});

it("a link to one section of the settings page takes the focus to that section's heading", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const close = openAt({ client: adminClient(), hash: "#/settings/session" });
  const heading = await inSettings().findByRole("heading", { level: 2, name: "Sessions" });
  await waitFor(() => {
    expect(globalThis.document.activeElement).toBe(heading);
  });
  globalThis.location.hash = "#/settings/appearance";
  const appearance = await inSettings().findByRole("heading", { level: 2, name: "Appearance" });

  await waitFor(() => {
    expect(globalThis.document.activeElement).toBe(appearance);
  });

  close();
});

async function landedFrom(hash: string): Promise<readonly [string, Element | null]> {
  const close = openAt({ client: adminClient(), hash });
  await waitFor(() => {
    expect(globalThis.location.hash).not.toBe(hash);
  });
  await waitFor(() => {
    expect(globalThis.document.activeElement).toBeInstanceOf(HTMLHeadingElement);
  });
  const landed: readonly [string, Element | null] = [globalThis.location.hash, globalThis.document.activeElement];
  close();
  return landed;
}

it("an old link to a settings section lands on the section that has it now, Account for a removed one", {
  timeout: 10_000,
}, async () => {
  expect.hasAssertions();

  const landed = [
    await landedFrom("#/settings/profile"),
    await landedFrom("#/settings/agents"),
    await landedFrom("#/settings/theme"),
    await landedFrom("#/settings/display"),
  ];

  expect(landed).toStrictEqual([
    ["#/settings/account", expect.objectContaining({ tagName: "H2", textContent: "Account" })],
    ["#/settings/account", expect.objectContaining({ tagName: "H2", textContent: "Account" })],
    ["#/settings/appearance", expect.objectContaining({ tagName: "H2", textContent: "Appearance" })],
    ["#/settings/appearance", expect.objectContaining({ tagName: "H2", textContent: "Appearance" })],
  ]);
});

it("a link to a section the settings page doesn't have is no page", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const close = openAt({ client: adminClient(), hash: "#/settings/nothing" });

  const missing = await screen.findByText("No page has this address.");

  expect(missing.textContent).toBe("No page has this address.");

  close();
});

it("the settings page's theme switch applies the theme at once and remembers it for the next visit", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const [before, applied] = await chooseLightThenLeave();
  const close = openAt({ client: adminClient(), hash: "#/" });
  await openSettings();

  expect([before, applied, chosenTheme(), themeSet()]).toStrictEqual([["System"], "light", ["Light"], "light"]);

  close();
});

it("choosing System leaves the theme to the operating system's setting", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const close = openAt({ client: adminClient(), hash: "#/" });
  await openSettings();
  fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
  const dark = themeSet();
  fireEvent.click(screen.getByRole("radio", { name: "System" }));

  expect([dark, themeSet(), chosenTheme()]).toStrictEqual(["dark", null, ["System"]]);

  close();
});

function wrapCodeSwitch(): HTMLElement {
  return inSettings().getByRole("switch", { name: "Wrap code" });
}

type Shown = readonly [string | null, string | null, boolean];

function textWithId(id: string | null): string | null {
  const found = globalThis.document.querySelector(`[id="${id ?? ""}"]`);
  if (found === null) {
    return null;
  }
  return found.textContent;
}

function wrapCodeShown(): Shown {
  const toggle = wrapCodeSwitch();
  return [
    toggle.getAttribute("aria-checked"),
    textWithId(toggle.getAttribute("aria-describedby")),
    Object.hasOwn(globalThis.document.documentElement.dataset, "wrapCode"),
  ];
}

async function displayOpened(): Promise<() => void> {
  const close = openAt({ client: adminClient(), hash: "#/settings/appearance" });
  await inSettings().findByRole("heading", { level: 2, name: "Appearance" });
  return close;
}

async function turnedOnThenLeft(): Promise<readonly Shown[]> {
  const close = await displayOpened();
  const before = wrapCodeShown();
  fireEvent.click(wrapCodeSwitch());
  const on = wrapCodeShown();
  close();
  return [before, on];
}

const HINT = "Wrap long lines in code blocks instead of scrolling sideways";

it("the settings page's Appearance section has Wrap code, off, which turns on at once and is remembered", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const [before, on] = await turnedOnThenLeft();
  const close = await displayOpened();
  const remembered = wrapCodeShown();
  fireEvent.click(wrapCodeSwitch());

  expect([before, on, remembered, wrapCodeShown()]).toStrictEqual([
    ["false", HINT, false],
    ["true", HINT, true],
    ["true", HINT, true],
    ["false", HINT, false],
  ]);

  close();
});

it("the Account section has your display name, Set avatar and Send a login link, and nothing of your agents", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const human = await newIdentity({ kind: "human", name: "web-settings-account-human" });
  await newIdentity({ kind: "agent", name: "web-settings-account-bot", owner: "web-settings-account-human" });
  const close = openAt({ client: human.client, hash: "#/settings/account" });
  const avatar = await inSettings().findByRole("group", { name: "Avatar" });
  fireEvent.click(inSettings().getByRole("button", { name: "Send a login link" }));
  const sent = await inSettings().findByText(/^It logs you in once/u);

  expect([
    inSettings().getByRole("form", { name: "Your display name" }).getAttribute("aria-label"),
    within(avatar).getByRole("button", { name: "Set avatar" }).textContent,
    sent.textContent.startsWith("It logs you in once"),
    within(inSettings().element()).queryByText(/web-settings-account-bot/u),
  ]).toStrictEqual(["Your display name", "Set avatar", true, null]);

  close();
});
