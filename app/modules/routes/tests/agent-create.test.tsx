import { expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { inPane, inProfile } from "./regions.ts";
import type { CookoutClient } from "../../sdk/index.ts";
import { alertSaying } from "./alerts.ts";
import { newIdentity } from "./identities.ts";
import { openAt } from "./render.tsx";

async function openPeople(client: CookoutClient): Promise<() => void> {
  const close = openAt({ client, hash: "#/people" });
  await screen.findByRole("list", { name: "Identities" });
  return close;
}

async function createAgentIn(name: string, displayName: string): Promise<HTMLElement> {
  fireEvent.click(inPane().getByRole("button", { name: "Create an agent" }));
  const dialog = await screen.findByRole("dialog", { name: "Create an agent" });
  fireEvent.change(within(dialog).getByRole("textbox", { name: /^New agent's name/u }), {
    target: { value: name },
  });
  fireEvent.change(within(dialog).getByRole("textbox", { name: /^Its display name/u }), {
    target: { value: displayName },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
  return dialog;
}

const JOINING =
  "Its harness joins with cookout join --as <its name>, which you approve; for CI or a service, use Make key on its profile.";

it("the Create an agent button in the People & agents header makes an agent you own, with its display name, and opens its profile", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const human = await newIdentity({ kind: "human", name: "web-create-human" });
  const close = await openPeople(human.client);
  const dialog = await createAgentIn("web-create-new", " New bot ");
  const [described, own] = [dialog.getAttribute("aria-describedby"), within(dialog).getByText(JOINING).id];
  await waitFor(() => {
    expect(globalThis.location.hash).toBe("#/people/web-create-new");
  });
  const heading = await inProfile().findByRole("heading", { level: 3, name: /web-create-new/u });
  const { identities } = await human.client.listIdentities();

  expect([
    identities.find((each) => each.name === "web-create-new"),
    heading.textContent,
    screen.queryByRole("dialog", { name: "Create an agent" }),
    described === own,
  ]).toStrictEqual([
    expect.objectContaining({ displayName: "New bot", kind: "agent", owner: "web-create-human" }),
    "New bot@web-create-newagent",
    null,
    true,
  ]);

  close();
});

it("a taken name is refused inline in the create dialog, which stays open with the text", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const human = await newIdentity({ kind: "human", name: "web-create-taken-human" });
  await newIdentity({ kind: "agent", name: "web-create-taken-bot", owner: "web-create-taken-human" });
  const close = await openPeople(human.client);
  const dialog = await createAgentIn("web-create-taken-bot", "Taken bot");
  const alert = await alertSaying("Couldn't create the agent (identity_exists)");

  expect([
    dialog.contains(alert),
    within(dialog).getByRole("textbox", { name: /^New agent's name/u }),
    globalThis.location.hash,
  ]).toStrictEqual([true, expect.objectContaining({ value: "web-create-taken-bot" }), "#/people"]);

  close();
});

it("pressing Cancel closes the create dialog and gives focus back to Create an agent", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const human = await newIdentity({ kind: "human", name: "web-create-cancel-human" });
  const close = await openPeople(human.client);
  const opener = inPane().getByRole("button", { name: "Create an agent" });
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog", { name: "Create an agent" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  await waitFor(() => {
    expect([screen.queryByRole("dialog"), globalThis.document.activeElement]).toStrictEqual([null, opener]);
  });

  close();
});
