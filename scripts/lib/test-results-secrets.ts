import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

interface Removing {
  readonly dir: string;
  readonly known: readonly string[];
}

interface Held {
  readonly file: string;
  readonly what: readonly string[];
}

const TOKEN = /cookout_[\w-]{40,}/u;
const AUTHORIZATION = /authorization["']?\s*[:=]/iu;
const NEEDLES: readonly { readonly needle: string; readonly what: string }[] = [
  { needle: "#/login-link/", what: "a login link" },
  { needle: "/v1/login-links/redeem", what: "a login link's redemption" },
  { needle: "cookout_session=", what: "the session cookie" },
];
const TRACE = ".zip";
const TRACE_HELD = "a trace, whose compressed requests can't be checked";
const OWN = "the run's own credential";
const NONE = 0;

function unless(holds: boolean, what: string): readonly string[] {
  if (holds) {
    return [];
  }
  return [what];
}

function holdsOwn(content: string, known: readonly string[]): readonly string[] {
  if (known.some((secret) => secret !== "" && content.includes(secret))) {
    return [OWN];
  }
  return [];
}

function patternsIn(content: string): readonly string[] {
  return [
    ...unless(!TOKEN.test(content), "a cookout token or session"),
    ...unless(!AUTHORIZATION.test(content), "an Authorization header"),
  ];
}

function heldIn(file: string, known: readonly string[]): readonly string[] {
  if (file.endsWith(TRACE)) {
    return [TRACE_HELD];
  }
  const content = readFileSync(file, "latin1");
  return [
    ...patternsIn(content),
    ...NEEDLES.filter(({ needle }) => content.includes(needle)).map(({ what }) => what),
    ...holdsOwn(content, known),
  ];
}

function filesUnder(dir: string): readonly string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { encoding: "utf8", recursive: true })
    .map((name) => path.join(dir, name))
    .filter((file) => statSync(file).isFile());
}

function removeSecrets({ dir, known }: Removing): readonly Held[] {
  const held = filesUnder(dir)
    .map((file): Held => ({ file, what: heldIn(file, known) }))
    .filter((entry: Held) => entry.what.length > NONE);
  for (const { file } of held) {
    rmSync(file);
  }
  return held.map((entry: Held): Held => ({ file: path.relative(dir, entry.file), what: entry.what }));
}

export { removeSecrets };
