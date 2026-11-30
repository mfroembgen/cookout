import { agentShown, newIdentity } from "./identities.ts";
import { expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { CookoutClient } from "../../sdk/index.ts";
import { inPane } from "./regions.ts";
import { viewOpened } from "./view-opened.ts";

const ONLY_IDENTITIES = ["listIdentities"] as const;
const AGENTS = 30;
const PAD = 2;
const PAGE = 25;
const ONE = 1;
const CREW = 3;

function rowTexts(): readonly string[] {
  const texts: string[] = [];
  for (const row of within(screen.getByRole("list", { name: "Identities" })).queryAllByRole("link")) {
    texts.push(row.textContent);
  }
  return texts;
}

function filterBy(text: string): void {
  fireEvent.change(screen.getByRole("textbox", { name: "Filter by name" }), { target: { value: text } });
}

function kind(label: string): HTMLElement {
  return inPane().getByRole("radio", { name: (name) => name.startsWith(`${label} `) });
}

function pageButton(label: string): HTMLElement {
  return inPane().getByRole("button", { name: label });
}

async function rowsShown(count: number): Promise<void> {
  await waitFor(() => {
    expect(rowTexts()).toHaveLength(count);
  });
}

async function hashIs(hash: string): Promise<void> {
  await waitFor(() => {
    expect(globalThis.location.hash).toBe(hash);
  });
}

async function crewOf(prefix: string): Promise<CookoutClient> {
  const human = await newIdentity({ kind: "human", name: `${prefix}-human` });
  await newIdentity({ kind: "agent", name: `${prefix}-aide`, owner: `${prefix}-human` });
  await newIdentity({ kind: "agent", name: `${prefix}-loner` });
  return human.client;
}

async function agentsOf(prefix: string): Promise<CookoutClient> {
  const human = await newIdentity({ kind: "human", name: `${prefix}-human` });
  const names = [...Array.from({ length: AGENTS }).keys()].map(
    (at) => `${prefix}-aide-${String(at).padStart(PAD, "0")}`,
  );
  await Promise.all(
    names.map(async (name) => {
      await newIdentity({ kind: "agent", name, owner: `${prefix}-human` });
    }),
  );
  return human.client;
}

it("the Mine choice shows only the agents you own, and counts them like the other choices", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const { close } = await viewOpened({
    client: await crewOf("web-people-mine"),
    hash: "#/people",
    waitingOn: ONLY_IDENTITIES,
  });
  filterBy("web-people-mine");
  await rowsShown(CREW);
  const count = inPane().getByText("Mine 1").textContent;
  fireEvent.click(kind("Mine"));
  await rowsShown(ONE);

  expect([count, rowTexts()]).toStrictEqual(["Mine 1", [`${agentShown("web-people-mine-aide")}agentAgent`]]);

  close();
});

async function pagesOpened(prefix: string): Promise<() => void> {
  const { close } = await viewOpened({ client: await agentsOf(prefix), hash: "#/people", waitingOn: ONLY_IDENTITIES });
  filterBy(prefix);
  await rowsShown(PAGE);
  return close;
}

it("the list shows 25 a page, and Next and Previous move through the pages, kept in the address", {
  timeout: 10_000,
}, async () => {
  expect.hasAssertions();

  const close = await pagesOpened("web-people-pages");
  const first = [inPane().getByText("1–25 of 31").textContent, pageButton("Previous").getAttribute("aria-disabled")];
  fireEvent.click(pageButton("Next"));
  await rowsShown(AGENTS + ONE - PAGE);
  const second = [globalThis.location.hash, inPane().getByText("26–31 of 31").textContent];
  fireEvent.click(pageButton("Previous"));
  await hashIs("#/people");

  expect([first, second]).toStrictEqual([
    ["1–25 of 31", "true"],
    ["#/people?page=2", "26–31 of 31"],
  ]);

  close();
});

it("a filter change goes back to page 1", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  const close = await pagesOpened("web-people-restart");
  fireEvent.click(pageButton("Next"));
  await hashIs("#/people?page=2");
  filterBy("web-people-restart-aide");
  await hashIs("#/people");

  expect(inPane().getByText("1–25 of 30").textContent).toBe("1–25 of 30");

  close();
});
