import type { CookoutClient, EventStream, ListChannelsResponse } from "../../sdk/index.ts";
import { expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { inPane, inSidebar } from "./regions.ts";
import { adminClient } from "./identities.ts";
import { openAt } from "./render.tsx";
import { watched } from "./watched.ts";

interface Posting {
  readonly channel: string;
  readonly text: string;
  readonly others?: readonly string[];
}

async function postedIn({ channel, others = [], text }: Posting): Promise<void> {
  await Promise.all(
    others.map(async (name) => {
      await adminClient().createChannel({ name });
    }),
  );
  await adminClient().createChannel({ name: channel });
  await adminClient().createMessage({ channel, text });
}

interface Opening {
  readonly channel: string;
  readonly client?: CookoutClient;
}

async function opened({ channel, client = adminClient() }: Opening): Promise<() => Promise<void>> {
  const { live, stream } = watched(client);
  const unmount = openAt({ client, hash: `#/channels/${channel}`, live });
  const events: EventStream = await stream;
  await inSidebar().findByRole("link", { name: `#${channel}` });
  return async () => {
    unmount();
    await events.close();
  };
}

function linksOf(element: unknown): readonly string[] {
  if (!(element instanceof HTMLElement)) {
    return [];
  }
  const links: string[] = [];
  for (const link of element.querySelectorAll("a")) {
    links.push(`${link.textContent} ${link.getAttribute("href") ?? ""}`);
  }
  return links;
}

function firstStarting(selector: string, start: string): Element | null {
  for (const element of inPane().element().querySelectorAll(selector)) {
    if (element.textContent.startsWith(start)) {
      return element;
    }
  }
  return null;
}

async function shownIn(selector: string, start: string): Promise<readonly string[]> {
  const links = await waitFor(() => {
    const shown = firstStarting(selector, start);
    if (shown === null) {
      throw new Error(`no ${selector} starting "${start}" yet`);
    }
    return linksOf(shown);
  });
  return links;
}

async function suggestedFor(text: string): Promise<readonly (string | null)[]> {
  fireEvent.change(screen.getByLabelText("Message", { selector: "textarea" }), { target: { value: text } });
  const list = await screen.findByRole("listbox", { name: "Channel suggestions" });
  const shown: (string | null)[] = [];
  for (const option of within(list).getAllByRole("option")) {
    shown.push(option.textContent);
  }
  return shown;
}

it("a message's #name of an existing channel is a link that opens the channel, and #name with no such channel or in code stays text", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const text = "See #chlink-target, not #chlink-missing or #917, and `#chlink-target` in code";
  await postedIn({ channel: "chlink-home", others: ["chlink-target"], text });
  const close = await opened({ channel: "chlink-home" });

  const links = await shownIn("p", "See #chlink-target");
  fireEvent.click(inPane().getByRole("link", { name: "#chlink-target" }));
  const heading = await screen.findByRole("heading", { level: 1, name: "#chlink-target" });

  expect([links, globalThis.location.hash, heading.textContent]).toStrictEqual([
    ["#chlink-target #/channels/chlink-target"],
    "#/channels/chlink-target",
    "#chlink-target",
  ]);

  await close();
});

it("a #name in a code block stays text", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  await postedIn({ channel: "chlink-block", text: "```\n#chlink-block\n```" });
  const close = await opened({ channel: "chlink-block" });

  await expect(shownIn("pre", "#chlink-block")).resolves.toStrictEqual([]);

  await close();
});

it("a channel created while the page is open starts linking without a reload", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  await postedIn({ channel: "chlink-live", text: "Over in #chlink-later now" });
  const close = await opened({ channel: "chlink-live" });
  const before = await shownIn("p", "Over in");

  await adminClient().createChannel({ name: "chlink-later" });
  await inSidebar().findByRole("link", { name: "#chlink-later" });

  const after = await shownIn("p", "Over in");

  expect([before, after]).toStrictEqual([[], ["#chlink-later #/channels/chlink-later"]]);

  await close();
});

function withoutChannel(client: CookoutClient, hidden: string): CookoutClient {
  return {
    ...client,
    listChannels: async (): Promise<ListChannelsResponse> => {
      const answer = await client.listChannels();
      return { channels: answer.channels.filter((channel) => channel.name !== hidden) };
    },
  };
}

it("links and # suggestions come only from the viewer's own channel list: a channel missing from it is neither linked nor suggested", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const others = ["chlink-hidden", "chlink-hidden-shown"];
  await postedIn({ channel: "chlink-own-list", others, text: "Try #chlink-hidden and #chlink-hidden-shown" });
  const close = await opened({ channel: "chlink-own-list", client: withoutChannel(adminClient(), "chlink-hidden") });

  const links = await shownIn("p", "Try");
  const suggested = await suggestedFor("#chlink-hidden");

  expect([links, suggested]).toStrictEqual([
    ["#chlink-hidden-shown #/channels/chlink-hidden-shown"],
    ["#chlink-hidden-shown"],
  ]);

  await close();
});

function refusingChannels(client: CookoutClient): CookoutClient {
  return {
    ...client,
    listChannels: async (): Promise<ListChannelsResponse> => {
      await client.whoami();
      throw new Error("The channel list is down");
    },
  };
}

it("while the channel list can't load, a message's #name stays text", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  await postedIn({ channel: "chlink-no-list", text: "Still #chlink-no-list" });
  const close = openAt({ client: refusingChannels(adminClient()), hash: "#/channels/chlink-no-list" });

  await inSidebar().findByText(/The channel list is down/u);

  await expect(shownIn("p", "Still")).resolves.toStrictEqual([]);

  close();
});
