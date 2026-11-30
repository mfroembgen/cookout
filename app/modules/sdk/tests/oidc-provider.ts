import type { OidcSettings } from "../../identities/server.ts";

const SIGNATURE = "RSASSA-PKCS1-v1_5";
const TOKEN_LIFETIME = 300;
const MILLISECONDS_PER_SECOND = 1000;
const RSA_KEY = {
  hash: "SHA-256",
  modulusLength: 2048,
  name: SIGNATURE,
  publicExponent: Buffer.from("010001", "hex"),
};
const JWT_HEADER = Buffer.from('{"alg":"RS256"}').toString("base64url");
type Metadata = Readonly<Record<string, string | undefined>>;
type ProviderFetch = NonNullable<OidcSettings["fetch"]>;
type TestProvider = OidcSettings & { readonly fetch: ProviderFetch };

function discovery(issuer: string): Readonly<Record<string, string | readonly string[]>> {
  return {
    authorization_endpoint: `${issuer}/authorize`,
    code_challenge_methods_supported: ["S256"],
    id_token_signing_alg_values_supported: ["RS256"],
    issuer,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ["code"],
    subject_types_supported: ["public"],
    token_endpoint: `${issuer}/token`,
    token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
    userinfo_endpoint: `${issuer}/userinfo`,
  };
}

interface Subject {
  readonly email: string;
  readonly name: string;
  readonly sub: string;
}

type Sign = (input: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;

type IdTokenClaims = Readonly<{ aud?: string | readonly string[]; azp?: string }>;

interface TokenRequest {
  readonly claims: IdTokenClaims;
  readonly client: string;
  readonly issuedAt: number;
  readonly issuer: string;
  readonly nonce: string;
  readonly sign: Sign;
  readonly sub: string;
}

async function tokenResponse({ claims, client, issuedAt, issuer, nonce, sign, sub }: TokenRequest): Promise<Response> {
  const payload = { aud: client, exp: issuedAt + TOKEN_LIFETIME, iat: issuedAt, iss: issuer, nonce, sub, ...claims };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const input = `${JWT_HEADER}.${body}`;
  const signature = await sign(Buffer.from(input));
  const signed = Buffer.from(signature).toString("base64url");
  return Response.json({ access_token: "test-access", id_token: `${input}.${signed}`, token_type: "Bearer" });
}

interface Provider {
  readonly claims: IdTokenClaims;
  readonly client: string;
  readonly issuedAt: number;
  readonly issuer: string;
  readonly jwks: () => Response;
  readonly metadata: Metadata;
  readonly sign: Sign;
  readonly subject: Subject;
}

function nonceFrom(body: string | null, issuer: string): string {
  return new URL(`?${body ?? ""}`, issuer).searchParams.get("code") ?? "";
}

function mockFetch(provider: Provider): ProviderFetch {
  const { claims, client, issuedAt, issuer, jwks, metadata, sign, subject } = provider;
  return async (url, { body }: { readonly body: string | null }) => {
    const { pathname } = new URL(url);
    if (pathname === "/token") {
      const nonce = nonceFrom(body, issuer);
      const signed = await tokenResponse({ claims, client, issuedAt, issuer, nonce, sign, sub: subject.sub });
      return signed;
    }
    if (pathname === "/userinfo") {
      return Response.json({ ...subject, email_verified: true });
    }
    if (pathname === "/jwks") {
      return jwks();
    }
    return Response.json({ ...discovery(issuer), ...metadata });
  };
}

interface OidcTestSettings {
  readonly claims?: IdTokenClaims;
  readonly configured: OidcSettings;
  readonly milliseconds: number;
  readonly metadata?: Metadata;
  readonly subject: Subject;
}

async function testOidcSettings({
  claims = {},
  configured,
  metadata = {},
  milliseconds,
  subject,
}: OidcTestSettings): Promise<TestProvider> {
  const crypto = globalThis.crypto.subtle;
  const keys = await crypto.generateKey(RSA_KEY, true, ["sign", "verify"]);
  const publicKey = await crypto.exportKey("jwk", keys.publicKey);
  const fetch = mockFetch({
    claims,
    client: configured.client,
    issuedAt: Math.floor(milliseconds / MILLISECONDS_PER_SECOND),
    issuer: configured.issuer,
    jwks: () => Response.json({ keys: [publicKey] }),
    metadata,
    sign: crypto.sign.bind(crypto, SIGNATURE, keys.privateKey),
    subject,
  });
  return { ...configured, fetch };
}

type UserInfo = Readonly<Record<string, string | boolean>>;

function withUserInfo(info: UserInfo): (settings: TestProvider) => TestProvider {
  return (settings) => ({
    ...settings,
    fetch: async (url, init) => {
      if (new URL(url).pathname === "/userinfo") {
        return Response.json(info);
      }
      const response = await settings.fetch(url, init);
      return response;
    },
  });
}

interface ObservedSecret {
  readonly secret: OidcSettings["clientSecret"];
  readonly observe: (value: string) => void;
}

function observeClientSecret({ secret, observe }: ObservedSecret): (settings: TestProvider) => TestProvider {
  return (settings) => ({
    ...settings,
    clientSecret: secret,
    fetch: async (url, init) => {
      if (new URL(url).pathname === "/token") {
        const encoded = init.body ?? "";
        const sent = new URL(`?${encoded}`, url).searchParams.get("client_secret") ?? "";
        observe(sent);
      }
      const response = await settings.fetch(url, init);
      return response;
    },
  });
}

export { type IdTokenClaims, type Metadata, type TestProvider, observeClientSecret, testOidcSettings, withUserInfo };
