import type { CookoutClient, CreateIdentityRequest } from "../../../sdk/index.ts";
import { createTestAgent, testClient } from "../../../testing/index.ts";
import { readCookoutConnection } from "../../../config/index.ts";
import { sessionFromLoginLink } from "../../../../../scripts/lib/login-link-session.ts";

export interface Person {
  readonly client: CookoutClient;
  readonly token: string;
}

export function adminClient(): CookoutClient {
  return testClient();
}

export interface Creating {
  readonly by: CookoutClient;
  readonly request: CreateIdentityRequest;
  readonly url?: string;
}

export async function credentialOf({
  by,
  request,
  url = readCookoutConnection().url ?? "",
}: Creating): Promise<string> {
  if (request.kind === "human") {
    const { loginLink } = await by.createIdentity({ ...request, kind: "human" });
    const session = await sessionFromLoginLink({ link: loginLink.link, url });
    return session;
  }
  const { kind: _kind, ...agent } = request;
  const { token } = await createTestAgent({ by, ...agent });
  return token;
}

export async function newIdentity(request: CreateIdentityRequest): Promise<Person> {
  const token = await credentialOf({ by: adminClient(), request });
  return { client: testClient({ token }), token };
}
