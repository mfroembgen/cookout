import type { ChannelResponse, CookoutClient } from "@ai-hero/cookout/sdk";
import { Context, Effect, Layer, ManagedRuntime, String as Str } from "effect";
import { CookoutUnderTest, cookoutUnderTest } from "./cookout-under-test.ts";
import type { Fixtures, Page, PlaywrightTestArgs } from "@playwright/test";
import type { CookoutUnderTestService } from "./cookout-under-test.ts";
import type { CreatedIdentity } from "./session.ts";
import { loginLinkPage } from "./login-link.ts";
import { requireExampleWebhookCommand } from "./example-command.ts";

interface BrowserRun {
  readonly url: string;
  readonly prefix: string;
  readonly createAgent: (name: string) => Promise<CreatedIdentity>;
  readonly createHuman: (name: string) => Promise<CreatedIdentity>;
  readonly createChannel: (name: string) => Promise<ChannelResponse>;
  readonly logIn: (name: string) => Promise<void>;
  readonly requireExampleCommand: () => Promise<void>;
}

interface BrowserFixtures {
  readonly cookout: BrowserRun;
}

const EVENTS_PATH = "/v1/events";
const bridge = ManagedRuntime.make(Layer.empty);

interface LoggingIn {
  readonly admin: CookoutClient;
  readonly page: Page;
  readonly url: string;
}

function logIn({ admin, page, url }: LoggingIn): (name: string) => Promise<void> {
  return (name) =>
    bridge.runPromise(
      Effect.gen(function* logInWithStream() {
        const { link } = yield* Effect.promise(() => admin.createLoginLink(name));
        const streamOpen = page.waitForResponse((response) => Str.includes(EVENTS_PATH)(response.url()));
        yield* Effect.promise(() => page.goto(loginLinkPage({ link, url })));
        yield* Effect.promise(() => streamOpen);
      }),
    );
}

function browserRun(cookout: CookoutUnderTestService, page: Page): BrowserRun {
  return {
    createAgent: (name) => bridge.runPromise(cookout.createAgent(name)),
    createChannel: (name) => bridge.runPromise(cookout.createChannel(name)),
    createHuman: (name) => bridge.runPromise(cookout.createHuman(name)),
    logIn: logIn({ admin: cookout.admin, page, url: cookout.url }),
    prefix: cookout.prefix,
    requireExampleCommand: () => bridge.runPromise(requireExampleWebhookCommand(cookout)),
    url: cookout.url,
  };
}

const browserFixtures: Fixtures<BrowserFixtures, object, PlaywrightTestArgs> = {
  cookout: ({ page }, use) =>
    bridge.runPromise(
      Effect.scoped(
        Effect.gen(function* openRun() {
          const context = yield* Layer.build(cookoutUnderTest);
          const cookout = Context.get(context, CookoutUnderTest);
          yield* Effect.promise(() => use(browserRun(cookout, page)));
        }),
      ),
    ),
};

export { type BrowserFixtures, type BrowserRun, browserFixtures };
