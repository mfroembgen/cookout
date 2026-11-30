import { loginLinkWebPath, redeemLoginLinkPath } from "../../logins/index.ts";
import { adminClient } from "./identities.ts";
import { request } from "../../http/client.ts";
import { sessionCookieName } from "../../identities/index.ts";
import { webTestCookout } from "../../../../scripts/web-test-server.ts";

const FIREFOX_ON_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const PREFIX = `${sessionCookieName}=`;

export async function firefoxSession(name: string): Promise<string> {
  const { loginLink } = await adminClient().createIdentity({ kind: "human", name });
  const [, secret = ""] = loginLink.link.split(loginLinkWebPath);
  const answer = await request({
    baseUrl: webTestCookout().url,
    body: { secret },
    headers: { "user-agent": FIREFOX_ON_LINUX },
    method: "POST",
    path: redeemLoginLinkPath,
  });
  const cookie = answer.headers.getSetCookie().find((set) => set.startsWith(PREFIX)) ?? "";
  const [pair = ""] = cookie.split(";");
  return pair.slice(PREFIX.length);
}
