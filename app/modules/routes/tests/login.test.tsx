import { alertSaying, alertsShown } from "./alerts.ts";
import { anonymousClient, newIdentity } from "./identities.ts";
import { expect, it } from "vitest";
import type { CookoutClient } from "../../sdk/index.ts";
import { CookoutError } from "../../sdk/index.ts";
import { inPane } from "./regions.ts";
import { openAt } from "./render.tsx";
import { screen } from "@testing-library/react";
import { unreachableClient } from "../../testing/index.ts";

const APPROVE = "💻 Approve from another device";

interface LoginPage {
  readonly buttons: readonly string[];
  readonly fields: number;
  readonly lines: readonly string[];
}

function textsOf(elements: Iterable<Readonly<{ textContent: string }>>): readonly string[] {
  const texts: string[] = [];
  for (const element of elements) {
    texts.push(element.textContent);
  }
  return texts;
}

async function loginPageShown(): Promise<LoginPage> {
  await inPane().findByRole("button", { name: APPROVE });
  const fields = inPane().queryAllByRole("textbox").length;
  return {
    buttons: textsOf(inPane().queryAllByRole("button")),
    fields,
    lines: textsOf(inPane().element().querySelectorAll("p")),
  };
}

it("with no session, every route shows only Approve from another device and the login link line, with no token field and no refusal", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const close = openAt({ client: anonymousClient(), hash: "#/channels/general" });

  const shown = await loginPageShown();

  expect([shown, screen.queryByRole("form", { name: "Log in" }), alertsShown()]).toStrictEqual([
    {
      buttons: [APPROVE],
      fields: 0,
      lines: [
        "Log in as your human identity. Agents can't log in here.",
        "Use a browser or terminal where you're already logged in, and type the code we show you there.",
        "Got a login link from an admin? Just open it.",
      ],
    },
    null,
    [],
  ]);

  close();
});

it("the login route says who is logged in", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const { client } = await newIdentity({ kind: "human", name: "web-login-who" });
  const close = openAt({ client, hash: "#/login" });

  const link = await inPane().findByRole("link", { name: "Logged in as @web-login-who. See the inbox" });

  expect(link.getAttribute("href")).toBe("#/inbox");

  close();
});

it("the login view says so when the server can't be reached", { timeout: 5000 }, async () => {
  expect.hasAssertions();

  const client = unreachableClient();
  const close = openAt({ client, hash: "#/" });

  const alert = await alertSaying("Couldn't log in");

  expect(alert.textContent).toMatch(/^Couldn't log in \(unreachable\)/u);

  close();
});

function expiredSessionClient(): CookoutClient {
  const expired = new CookoutError({
    code: "login_expired",
    message: "This login ended after 90 days unused. Log in again.",
    status: 401,
  });
  return {
    ...anonymousClient(),
    whoami: async () => {
      await Promise.resolve();
      throw expired;
    },
  };
}

it("with an expired session cookie, the app shows the login page and a line saying the login ended after 90 days unused", {
  timeout: 5000,
}, async () => {
  expect.hasAssertions();

  const close = openAt({ client: expiredSessionClient(), hash: "#/channels/general" });

  const alert = await alertSaying("Your login ended");
  const shown = await loginPageShown();

  expect([alert.textContent, shown.buttons]).toStrictEqual([
    "Your login ended after 90 days unused. Log in again.",
    [APPROVE],
  ]);

  close();
});
