import { expect, it } from "vitest";
import { hrefOf, locationOf, profileHref } from "../../paths/index.ts";
import type { IdentityName } from "../../sdk/index.ts";
import { isIdentityName } from "../../identities/index.ts";

const REPLY = "#/channels/general/threads/7/messages/9";

function nameOf(text: string): IdentityName {
  if (!isIdentityName(text)) {
    throw new TypeError(`${text} is no identity name`);
  }
  return text;
}

const ADA = nameOf("ada");

function rebuilt(hash: string): string {
  const { route } = locationOf(hash);
  if (route.name !== "thread") {
    throw new TypeError(`${hash} is no thread route`);
  }
  return hrefOf(route);
}

function inboxRebuilt(hash: string): string {
  const { route } = locationOf(hash);
  if (route.name !== "inbox") {
    throw new TypeError(`${hash} is no inbox route`);
  }
  return hrefOf(route);
}

it("a link to one reply names its channel, thread and message, and builds back to the same hash", {
  timeout: 1000,
}, () => {
  expect.hasAssertions();

  expect(locationOf(REPLY)).toStrictEqual({
    profile: null,
    route: { channel: "general", message: 9, name: "thread", thread: 7 },
  });
  expect(rebuilt(REPLY)).toBe(REPLY);
});

it("a top-level message's own link names the thread as its message", { timeout: 1000 }, () => {
  expect.hasAssertions();

  const own = "#/channels/general/threads/7/messages/7";

  expect(locationOf(own).route).toStrictEqual({ channel: "general", message: 7, name: "thread", thread: 7 });
  expect(rebuilt(own)).toBe(own);
});

it("a thread link without a message still names no message", { timeout: 1000 }, () => {
  expect.hasAssertions();

  const thread = "#/channels/general/threads/7";

  expect(locationOf(thread).route).toStrictEqual({ channel: "general", name: "thread", thread: 7 });
  expect(rebuilt(thread)).toBe(thread);
});

it("a link to a thread on its own names it alone, and builds back to the same hash", { timeout: 1000 }, () => {
  expect.hasAssertions();

  const alone = "#/channels/general/threads/7/alone";

  expect(locationOf(alone).route).toStrictEqual({ alone: true, channel: "general", name: "thread", thread: 7 });
  expect(rebuilt(alone)).toBe(alone);
  expect(locationOf("#/channels/general/threads/x/alone").route).toStrictEqual({ name: "missing" });
});

it("a reply link whose message isn't a message ID names no page", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(
    ["#/channels/general/threads/7/messages/x", "#/channels/general/threads/7/messages/0"].map(
      (hash) => locationOf(hash).route,
    ),
  ).toStrictEqual([{ name: "missing" }, { name: "missing" }]);
});

it("an Inbox link to one message names its thread and message, and builds back to the same hash", {
  timeout: 1000,
}, () => {
  expect.hasAssertions();

  const opened = "#/inbox/general/7/messages/9";

  expect(locationOf(opened).route).toStrictEqual({
    name: "inbox",
    selected: { channel: "general", message: 9, thread: 7 },
  });
  expect(inboxRebuilt(opened)).toBe(opened);
});

it("an Inbox link whose message isn't a message ID names no page", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(locationOf("#/inbox/general/7/messages/x").route).toStrictEqual({ name: "missing" });
});

it("a profile opened over a reply link opens beside the channel", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(locationOf(`${REPLY}?profile=ada`)).toStrictEqual({
    profile: "ada",
    route: { channel: "general", name: "channel" },
  });
});

function schedulesRebuilt(hash: string): string {
  const { route } = locationOf(hash);
  if (route.name !== "schedules") {
    throw new TypeError(`${hash} is no schedules route`);
  }
  return hrefOf(route);
}

it("a channel's Scheduled messages page has its own link, with or without one schedule selected, and builds back to the same hash", {
  timeout: 1000,
}, () => {
  expect.hasAssertions();

  const page = "#/channels/general/schedules";
  const selected = "#/channels/general/schedules/4";

  expect([locationOf(page).route, locationOf(selected).route]).toStrictEqual([
    { channel: "general", name: "schedules", selected: null },
    { channel: "general", name: "schedules", selected: 4 },
  ]);
  expect([schedulesRebuilt(page), schedulesRebuilt(selected)]).toStrictEqual([page, selected]);
  expect([
    locationOf("#/channels/General!/schedules").route,
    locationOf("#/channels/general/schedules/x").route,
  ]).toStrictEqual([{ name: "missing" }, { name: "missing" }]);
});

it("a people link names its page from 2 on, and builds back to the same hash", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(["#/people?page=3", "#/people/ada?page=2"].map((hash) => locationOf(hash).route)).toStrictEqual([
    { name: "people", page: 3 },
    { identity: "ada", name: "profile", page: 2 },
  ]);
  expect(hrefOf({ name: "people", page: 3 })).toBe("#/people?page=3");
  expect(hrefOf({ identity: ADA, name: "profile", page: 2 })).toBe("#/people/ada?page=2");
});

it("the people page's first page has no page in its link", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(locationOf("#/people?page=1").route).toStrictEqual({ name: "people" });
  expect(hrefOf({ name: "people", page: 1 })).toBe("#/people");
});

it("a page on any other link is missing, and one that isn't a number from 1 on opens the inbox", {
  timeout: 1000,
}, () => {
  expect.hasAssertions();

  const inbox = { name: "inbox", selected: null };

  expect(
    ["#/channels/general?page=2", "#/people?page=0", "#/people?page=x"].map((hash) => locationOf(hash).route),
  ).toStrictEqual([{ name: "missing" }, inbox, inbox]);
});

it("a profile opened beside a people page keeps the page", { timeout: 1000 }, () => {
  expect.hasAssertions();

  expect(locationOf("#/people?page=2?profile=ada").route).toStrictEqual({
    identity: "ada",
    name: "profile",
    page: 2,
  });
  expect(profileHref({ identity: ADA, route: { name: "people", page: 2 } })).toBe("#/people/ada?page=2");
});
