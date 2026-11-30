import type { CookoutClient, CreateIdentityRequest } from "../../sdk/index.ts";
import { createTestAgent, testAgentDisplayName, testClient } from "../../testing/index.ts";
import type { ClientMethod } from "./answering.ts";
import type { Session } from "../../board/index.ts";
import { createBoardStore } from "../../board/index.ts";
import { expect } from "vitest";
import { sessionFromLoginLink } from "../../../../scripts/lib/login-link-session.ts";
import { waitFor } from "@testing-library/react";
import { webTestCookout } from "../../../../scripts/web-test-server.ts";

const NONE = 0;
const ONE = 1;

interface Tracked {
  readonly client: CookoutClient;
  readonly settled: () => Promise<void>;
}

interface NewIdentity {
  readonly client: CookoutClient;
  readonly token: string;
  readonly revokeCredential: () => Promise<void>;
}

interface Revocable {
  readonly viewer: string;
  readonly revoked: string;
  readonly methods: readonly ClientMethod[];
}

interface RevocableView {
  readonly client: CookoutClient;
  readonly revokeCredential: () => Promise<void>;
}

function anonymousClient(): CookoutClient {
  return testClient({ env: {}, url: webTestCookout().url });
}

function clientWith(token: string): CookoutClient {
  return testClient({ env: {}, token, url: webTestCookout().url });
}

function tracked(client: CookoutClient): Tracked {
  let pending = NONE;
  const trackedClient = new Proxy(client, {
    get: (target, key): unknown => {
      const value: unknown = Reflect.get(target, key);
      if (typeof value !== "function") {
        return value;
      }
      return async (...args: readonly unknown[]): Promise<unknown> => {
        pending += ONE;
        try {
          const answer: unknown = await Reflect.apply(value, target, args);
          return answer;
        } finally {
          pending -= ONE;
        }
      };
    },
  });
  return {
    client: trackedClient,
    settled: async () => {
      await waitFor(() => {
        expect(pending).toBe(NONE);
      });
    },
  };
}

async function loginAlertsRead(person: CookoutClient): Promise<void> {
  const { alerts } = await person.inbox();
  await Promise.all(
    alerts.map(async ({ id }) => {
      await person.markOfflineAlertRead(id);
    }),
  );
}

async function credentialOf(by: CookoutClient, request: CreateIdentityRequest): Promise<string> {
  if (request.kind === "human") {
    const { loginLink } = await by.createIdentity({ ...request, kind: "human" });
    const session = await sessionFromLoginLink({ link: loginLink.link, url: webTestCookout().url });
    await loginAlertsRead(clientWith(session));
    return session;
  }
  const { kind: _kind, ...agent } = request;
  const { token } = await createTestAgent({ by, ...agent });
  return token;
}

interface Refusing {
  readonly client: CookoutClient;
  readonly refused: Promise<unknown>;
}

async function endCredential({ kind, name }: CreateIdentityRequest, token: string): Promise<void> {
  if (kind === "human") {
    const person = clientWith(token);
    const { sessions } = await person.listIdentitySessions(name);
    await Promise.all(
      sessions.map(async ({ id }) => {
        await person.revokeIdentitySession(name, id);
      }),
    );
    return;
  }
  const admin = testClient({ env: {}, token: webTestCookout().adminSession, url: webTestCookout().url });
  const { agentKeys } = await admin.listAgentKeys(name);
  await Promise.all(
    agentKeys.map(async ({ id }) => {
      await admin.revokeAgentKey(name, id);
    }),
  );
}

export function refusalNoticed(client: CookoutClient): Refusing {
  const refused = Promise.withResolvers<unknown>();
  return {
    client: {
      ...client,
      ack: async (messageId) => {
        const answer = await client.ack(messageId).catch((error: unknown) => {
          refused.resolve(error);
          throw error;
        });
        return answer;
      },
    },
    refused: refused.promise,
  };
}

export function adminClient(): CookoutClient {
  return clientWith(webTestCookout().adminSession);
}

export function sessionOf(client: CookoutClient): Session {
  return createBoardStore({ client, live: null, url: webTestCookout().url }).session;
}

export async function newIdentity(request: CreateIdentityRequest): Promise<NewIdentity> {
  const token = await credentialOf(adminClient(), request);
  const { client, settled } = tracked(clientWith(token));
  return {
    client,
    revokeCredential: async () => {
      await settled();
      await endCredential(request, token);
    },
    token,
  };
}

export async function revocableView({ methods, revoked, viewer }: Revocable): Promise<RevocableView> {
  const viewing = await newIdentity({ kind: "human", name: viewer });
  const revoking = await newIdentity({ kind: "human", name: revoked });
  const client: CookoutClient = { ...viewing.client };
  for (const method of methods) {
    Object.assign(client, { [method]: revoking.client[method] });
  }
  return { client, revokeCredential: revoking.revokeCredential };
}

export function agentShown(name: string): string {
  return `${testAgentDisplayName(name)}@${name}`;
}

export function agentOption(name: string): string {
  return `@${name}${testAgentDisplayName(name)}`;
}

export { anonymousClient, clientWith };
