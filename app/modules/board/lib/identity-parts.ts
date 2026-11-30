import type { Identities, IdentitiesClient, IdentityChange } from "./identities-slice.ts";
import type { IdentityCalls, IdentityCallsClient } from "./identity-calls.ts";
import type { LoginLink, LoginLinkClient } from "./login-link-part.ts";
import type { SessionClient, SessionPart } from "./session-part.ts";
import type { SessionsClient, SessionsPart } from "./agent-sessions-part.ts";
import type { SetupLink, SetupLinkClient } from "./setup-link-part.ts";
import type { WebLogin, WebLoginClient } from "./web-login-part.ts";
import type { Part } from "./slice.ts";
import { createIdentityCalls } from "./identity-calls.ts";
import { createLoginLink } from "./login-link-part.ts";
import { createPart } from "./slice.ts";
import { createSessionPart } from "./session-part.ts";
import { createSessionsPart } from "./agent-sessions-part.ts";
import { createSetupLink } from "./setup-link-part.ts";
import { createWebLogin } from "./web-login-part.ts";
import { identitiesSlice } from "./identities-slice.ts";

type IdentityPartsClient = IdentitiesClient &
  IdentityCallsClient &
  LoginLinkClient &
  SetupLinkClient &
  SessionClient &
  SessionsClient &
  WebLoginClient;

interface IdentityParts {
  readonly identities: Part<Identities, IdentityChange>;
  readonly sessions: SessionsPart;
  readonly session: SessionPart;
  readonly identityCalls: IdentityCalls;
  readonly webLogin: WebLogin;
  readonly loginLink: LoginLink;
  readonly setupLink: SetupLink;
}

interface IdentityPartsOptions {
  readonly changed: () => void;
  readonly client: IdentityPartsClient;
  readonly url: string;
}

function identityPartsOf({ changed, client, url }: IdentityPartsOptions): IdentityParts {
  const identities = createPart({ changed, client, slice: identitiesSlice });
  const sessions = createSessionsPart({ changed, client });
  const session = createSessionPart({ changed, client });
  return {
    identities,
    identityCalls: createIdentityCalls({ client, identities, sessions }),
    loginLink: createLoginLink({ client, loggedIn: session.loggedIn }),
    session,
    sessions,
    setupLink: createSetupLink({ client, loggedIn: session.loggedIn }),
    webLogin: createWebLogin({ client, loggedIn: session.loggedIn, url }),
  };
}

export type { AgentSessions, Sessions } from "./agent-sessions-part.ts";
export type { Identities } from "./identities-slice.ts";
export type { IdentityCalls } from "./identity-calls.ts";
export type { SessionState } from "./session-part.ts";
export type { LoginLink, LoginLinkState } from "./login-link-part.ts";
export type { SetupLink, SetupLinkState } from "./setup-link-part.ts";
export type { WebLogin, WebLoginState } from "./web-login-part.ts";
export { type IdentityParts, type IdentityPartsClient, identityPartsOf };
