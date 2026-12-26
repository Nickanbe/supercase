import { expect, test } from "vitest";
import { headersFor, RULES } from "../tools/host.mjs";

const AT = process.env.WEBSITE ? "/supercase" : ""; // see tools/host.mjs
const PACKER = `${AT}/assets/pack.worker-DvFw_AZv.js`, policies = (path: string) => RULES.filter((r) => new RegExp(`^${r.source}$`).test(path)).flatMap((r) => r.headers).filter((h) => h.key.toLowerCase() === "content-security-policy");

test("every file gets one content policy, and only the packer may make code", () => {
  for (const path of ["/", "/index.html", "/assets/index-DDdn36o3.js", "/assets/sans-C8jL0L0S.ttf", "/theme.js", "/NOTICES.txt", "/OFL.txt", "/nothing-here", "/assets/packXworker-x.js", "/x/assets/pack.worker-x.js"].map((path) => AT + path).concat(PACKER, AT || "/")) {
    // Two policies would add up, and the page's own would stop the packer.
    expect.soft(policies(path).length, path).toBe(1);
    expect.soft(/unsafe/.test(policies(path)[0].value), path).toBe(path === PACKER);
    expect.soft(policies(path)[0].value, path).toMatch(/^default-src 'none';.*frame-ancestors 'none'$/);
  }
});

test("the packer can reach nothing, not even its own site", () => {
  expect(headersFor(PACKER)["content-security-policy"]).toBe("default-src 'none'; script-src 'unsafe-eval'; frame-ancestors 'none'");
});
