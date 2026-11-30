import { Config, Redacted, String as Str } from "effect";

interface OidcEnvironment {
  readonly client: string;
  readonly clientSecret: Redacted.Redacted;
  readonly emailDomain: string;
  readonly issuer: string;
  readonly label: string;
}

function setting(name: string): Config.Config<string> {
  return Config.String(name).pipe(Config.withDefault(""));
}

const oidcEnvironment: Config.Config<OidcEnvironment> = Config.all({
  client: setting("COOKOUT_OIDC_CLIENT_ID"),
  clientSecret: Config.map(setting("COOKOUT_OIDC_CLIENT_SECRET"), Redacted.make),
  emailDomain: Config.map(setting("COOKOUT_OIDC_EMAIL_DOMAIN"), Str.toLowerCase),
  issuer: setting("COOKOUT_OIDC_ISSUER"),
  label: Config.map(setting("COOKOUT_OIDC_LABEL"), Str.trim),
});

export { type OidcEnvironment, oidcEnvironment };
