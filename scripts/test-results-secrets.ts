import { argv, env, exit } from "node:process";
import { removeSecrets } from "./lib/test-results-secrets.ts";

const FIRST_ARGUMENT = 2;
const EXIT_FAILURE = 1;
const [dir = ""] = argv.slice(FIRST_ARGUMENT);
if (dir === "") {
  console.error(
    "test-results-secrets: usage: node scripts/test-results-secrets.ts <test-results dir>. It removes each file there that holds a credential (the values of COOKOUT_TOKEN and COOKOUT_E2E_ADMIN_TOKEN among them) or a trace.",
  );
  exit(EXIT_FAILURE);
}
const held = removeSecrets({ dir, known: [env["COOKOUT_TOKEN"] ?? "", env["COOKOUT_E2E_ADMIN_TOKEN"] ?? ""] });
for (const { file, what } of held) {
  console.log(`test-results-secrets: removed ${file}, which holds ${what.join(" and ")}`);
}
console.log(`test-results-secrets: ${String(held.length)} file(s) removed from ${dir}`);
