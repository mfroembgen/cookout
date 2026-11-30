import { Option, String as Str } from "effect";
import { oidcCallbackPath, oidcLabelMeta, oidcStartMeta, oidcStartPath } from "../../../oidc/index.ts";
import type { OidcEnvironment } from "../../../config/server.ts";
import type { Redacted } from "effect";
import type { SecretsCipher } from "../../../secrets/server.ts";

interface ProviderRequest {
  readonly body: string | null;
  readonly headers: Readonly<Record<string, string>>;
  readonly method: string;
  readonly redirect: "manual";
  readonly signal: Readonly<AbortSignal> | null;
}

type ProviderFetch = (url: string, options: ProviderRequest) => Promise<Response>;

interface OidcSettings {
  readonly cipher: SecretsCipher;
  readonly client: string;
  readonly clientSecret: Redacted.Redacted;
  readonly emailDomain: string;
  readonly fetch?: ProviderFetch;
  readonly issuer: string;
  readonly label: string;
  readonly redirectUri: string;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hasCredentials(url: Readonly<URL>): boolean {
  return url.username !== "" || url.password !== "";
}

function isLoopbackUrl(url: Readonly<URL>): boolean {
  return LOOPBACK.has(url.hostname);
}

function isBoardUrl(url: Readonly<URL>): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && isLoopbackUrl(url));
}

function isIssuer(url: Readonly<URL>): boolean {
  return url.protocol === "https:" && url.search === "" && url.hash === "";
}

function urlOf(text: string): Option.Option<URL> {
  return Option.liftPredicate(text, (value) => URL.canParse(value)).pipe(
    Option.map((url) => new URL(url)),
    Option.filter((url: Readonly<URL>) => !hasCredentials(url)),
  );
}

interface SettingsInput {
  readonly environment: OidcEnvironment;
  readonly publicUrl: string;
  readonly cipher: SecretsCipher;
}

function settingsAt(environment: OidcEnvironment, cipher: SecretsCipher, board: Readonly<URL>): OidcSettings {
  const { client, clientSecret, emailDomain, issuer, label } = environment;
  return {
    cipher,
    client,
    clientSecret,
    emailDomain,
    issuer,
    label: Option.getOrElse(Option.liftPredicate(label, Str.isNonEmpty), () => "single sign-on"),
    redirectUri: new URL(oidcCallbackPath, board).href,
  };
}

function oidcSettingsFor({ environment, publicUrl, cipher }: SettingsInput): Option.Option<OidcSettings> {
  const issuer = Option.filter(urlOf(environment.issuer), isIssuer);
  if (Option.isNone(issuer) || environment.client === "" || environment.emailDomain === "") {
    return Option.none();
  }
  return Option.map(Option.filter(urlOf(publicUrl), isBoardUrl), (board: Readonly<URL>) =>
    settingsAt(environment, cipher, board),
  );
}

function withOidcSignIn({ label, redirectUri }: OidcSettings): (html: string) => string {
  const content = encodeURIComponent(label);
  const start = new URL(oidcStartPath, redirectUri).href;
  const labelTag = `<meta name="${oidcLabelMeta}" content="${content}" />`;
  const startTag = `<meta name="${oidcStartMeta}" content="${start}" />`;
  return Str.replace("</head>", `${labelTag}${startTag}</head>`);
}

export { type OidcSettings, type ProviderFetch, isLoopbackUrl, oidcSettingsFor, withOidcSignIn };
