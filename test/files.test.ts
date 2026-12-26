import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { extension } from "../src/app/extension";
import { start, type Mix } from "../src/app/mix";
import { onlyMakesCode } from "../src/app/policy";
import { buildFont } from "../src/engine/build";
import { readableOn } from "../src/engine/writer";
import { PARTS as ALL } from "../src/parts/index";
import { headersFor } from "../tools/host.mjs";
import { loadBase, palette } from "./shape";

/** The files in a zip that has nothing packed smaller, which is how ours are. */
function unzip(zip: Uint8Array): Record<string, string> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength), text = new TextDecoder(), out: Record<string, string> = {};
  for (let at = 0; v.getUint32(at, true) === 0x04034b50; ) {
    const size = v.getUint32(at + 18, true), name = at + 30, body = name + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    out[text.decode(zip.subarray(name, name + v.getUint16(at + 26, true)))] = text.decode(zip.subarray(body, body + size));
    at = body + size;
  }
  return out;
}
const mixOf = (more: Partial<Mix> = {}): Mix => ({ ...start(null, "").mix, ...more }), some = (...bytes: number[]) => new Uint8Array(bytes);
const zipOf = (more: Partial<Mix> = {}, home = "http://supercase.example:4178/", own = 0, sans = some(1)) => extension(mixOf(more), { sans, mono: some(2), code: some(3) }, own, { licence: "licence", notices: "notices" }, home);
const make = (...what: Parameters<typeof zipOf>) => unzip(zipOf(...what));
/** One file, without the folder and the random part of its name. */
const pick = (files: Record<string, string>, name: string) => files[Object.keys(files).find((f) => f.endsWith(`-chrome/${name}`))!];
const code = (body: string) => `data:text/javascript,${encodeURIComponent(body)}`;
/** What the extension's own code gets to read. */
interface Row { id: string; title: string; eg: string; name: string; off: string; looks: { id: string; set: string; tinted?: true }[]; color?: string; ink?: number }
const partsOf = async (files: Record<string, string>) => (await import(/* @vite-ignore */ code(pick(files, "parts.js")))) as { HOME: string; KEY: string; START: { off: string[]; look: Record<string, string>; color: Record<string, string>; mono: boolean }; COLORS: { title: string; value: string; onTop: string }[]; PARTS: Row[] };
/** That code itself, the way the browser runs it. */
const switchesOf = (files: Record<string, string>) => import(/* @vite-ignore */ code(pick(files, "switches.js").replace('"./parts.js"', JSON.stringify(code(pick(files, "parts.js"))))));

test("it can only be made on a website, because its link goes back there", () => {
  for (const home of ["file:///Users/someone/supercase/", "data:text/html,x", "javascript:alert(1)"]) expect.soft(() => zipOf({}, home), home).toThrow("on a website");
  expect(() => zipOf({ colour: { slop: "#f0309c; } body { display: none" } }), "a color that isn't one").toThrow("not a color");
});

test("the extension's files stay in one folder", () => {
  const files = Object.keys(make());
  expect(files).toHaveLength(39);
  for (const f of files) expect.soft(f).toMatch(/^Supercase-chrome\/((fonts|icons|off|look)\/)?[\w.-]+$/);
});

test("the extension asks for what it needs and no more, and nothing in it sends anything", () => {
  const files = make(), manifest = JSON.parse(pick(files, "manifest.json")), { web_accessible_resources: open, ...rest } = manifest;
  expect(rest).toMatchObject({ manifest_version: 3, permissions: ["scripting", "storage", "webNavigation"], host_permissions: ["<all_urls>"], incognito: "not_allowed", background: { service_worker: "background.js", type: "module" }, content_security_policy: { extension_pages: "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'" } });
  expect(Object.keys(rest).sort()).toEqual(["action", "background", "content_security_policy", "description", "host_permissions", "icons", "incognito", "key", "manifest_version", "minimum_chrome_version", "name", "permissions", "version"]);
  // Pages can load the fonts and nothing else, so no website can put the switches in a frame of its own.
  expect(open).toHaveLength(1);
  expect(open[0].resources.map((r: string) => r.replace(/[0-9a-f]{8}/, "…"))).toEqual(["fonts/sans-….ttf", "fonts/mono-….ttf", "fonts/code-….ttf"]);
  for (const path of [...open[0].resources, ...Object.values(manifest.icons), manifest.action.default_popup, manifest.background.service_worker]) expect.soft(pick(files, path as string), path as string).toBeDefined();
  expect(pick(files, "popup.css")).toMatch(/fonts\/sans-[^]*\[role="switch"\][^]*#site/); // its fonts, the rows it shares with the page, and its own rules
  // Its code only adds style rules. Nothing of it runs inside a website, and it neither calls anyone nor listens to anyone.
  const code = Object.entries(files).filter(([f]) => /\.(js|html)$/.test(f));
  expect(code.map(([f]) => f.split("/").pop()).sort()).toEqual(["background.js", "parts.js", "popup.html", "popup.js", "switches.js"]);
  for (const [f, body] of code) for (const word of ["executeScript", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "Message", "connect", "eval", "Function(", "innerHTML", "document.write", "import(", "http-equiv", "world:", "js:"]) expect.soft(body.includes(word), `${f}: ${word}`).toBe(false);
});

test("the same choices make the same extension for everyone, and its ID is always the same", () => {
  expect(zipOf()).toEqual(zipOf());
  // Websites get to see the ID. It comes from this key, and without one it would come from the name of the folder it is in.
  const ids = [make(), make({ on: { cuss: true } }, "https://my-site.example/", 3, some(9))].map((files) => {
    const der = Buffer.from(JSON.parse(pick(files, "manifest.json")).key, "base64");
    return [...createHash("sha256").update(der).digest("hex").slice(0, 32)].map((x) => String.fromCharCode(97 + parseInt(x, 16))).join("");
  });
  expect(ids).toEqual(["ejedpnhoennemmacbohgmbakfcgenaga", "ejedpnhoennemmacbohgmbakfcgenaga"]);
  // Another font gets another file name, or pages that are open would keep the old one.
  const open = (files: Record<string, string>) => [pick(files, "font.css"), ...JSON.parse(pick(files, "manifest.json")).web_accessible_resources[0].resources].join("\n");
  expect(open(make({}, undefined, 0, some(9)))).not.toBe(open(make()));
});

test("the switches start over after a download with something else picked, and not after an update", async () => {
  const key = async (...what: Parameters<typeof zipOf>) => (await partsOf(make(...what))).KEY, usual = await key();
  expect(await key()).toBe(usual);
  expect(await key({}, undefined, 0, some(9)), "the same choices, in fonts with better rules").toBe(usual);
  for (const other of [await key({ on: { cuss: true } }), await key({ look: { cuss: "bar" } }), await key({ colour: { slop: "#123456" } }), await key({ kind: "mono" }), await key({ on: { own: true } }, undefined, 2)]) expect.soft(other).not.toBe(usual);
});

test("in a folder of a bigger website, it leaves only that folder alone", async () => {
  const { apply, isHome, NOTHING, tidy } = await switchesOf(make({}, "https://my-site.example/supercase/"));
  let rules: { excludeMatches: string[] }[] = [];
  Object.assign(globalThis, { chrome: { runtime: { getManifest: () => ({}) }, scripting: { getRegisteredContentScripts: async () => [], registerContentScripts: async (x: typeof rules) => { rules = x; } }, tabs: { query: async () => [] } } });
  await apply(tidy(), NOTHING);
  const skipped = (url: string) => rules[0].excludeMatches.some((m) => new RegExp(`^${m.split("*").map((x) => x.replace(/[\\.?+/]/g, "\\$&")).join(".*")}$`).test(url));
  const PAGES = { "supercase/": true, "supercase": true, "supercase/index.html": true, "supercase/?x=1": true, "supercase?x=1": true, "": false, "supercase-blog/": false, "supercase2/": false, "blog/supercase/": false };
  for (const [page, home] of Object.entries(PAGES)) for (const x of ["http", "https"]) expect.soft([page, isHome(`${x}://my-site.example/${page}`), skipped(`${x}://my-site.example/${page}`)]).toEqual([page, home, home]);
  for (const url of ["ftp://my-site.example/supercase/", "https://other.example/supercase/"]) expect.soft([url, isHome(url), skipped(url)]).toEqual([url, false, false]);
});

test("the extension leaves the page that makes it alone, and what you type as it is", async () => {
  const files = make(), css = pick(files, "font.css"), { HOME, PARTS } = await partsOf(files);
  expect(HOME).toBe("supercase.example:4178");
  // In a folder of a bigger website, only that folder. Some hosts also show the page without the last slash.
  expect((await partsOf(make({}, "https://my-site.example/supercase/"))).HOME).toBe("my-site.example/supercase");
  const [reading, code, typing] = css.match(/^  .*$/gm)!;
  for (const rule of [code, typing]) expect.soft(rule).toMatch(/"cv06" 1, .*"cv09" 1[ ,]/);
  expect(reading).toContain('var(--supercase-typos, "cv06" 0)');
  expect(typing).toMatch(/^ {2}:root :is\(input, textarea, select, :read-write, :empty, :not\([a-z\d, ]+\)\):not\(/);
  // Every switch and every look has a rule that listens to it, and a file that sets it.
  for (const p of PARTS) {
    expect.soft(css).toContain(`var(${p.name}, ${p.looks[0].set})`);
    for (const [file, value] of [[`off/${p.id}.css`, p.off], ...p.looks.slice(1).map((x) => [`look/${p.id}.${x.id}.css`, x.set])]) expect.soft(pick(files, file), file).toBe(`:root { ${p.name}: ${value} !important; }\n`);
  }
  expect(css).toContain("font-family: var(--supercase-text, ");
});

test("the extension starts the way things are on the page", async () => {
  const { START, PARTS, COLORS } = await partsOf(make({ on: { cuss: true, slop: true, code: true }, look: { cuss: "line", slop: "wave" }, colour: { slop: "#123456", spam: "#a84dff" }, kind: "mono" }));
  expect(START).toEqual({ off: PARTS.map((p) => p.id).filter((id) => !["cuss", "slop", "code"].includes(id)), look: { cuss: "line" }, color: { slop: "#123456" }, mono: true });
  // A color of your own gets a place next to the usual ones. Whatever is on top of a color has to be readable.
  expect(COLORS.map((c) => c.title)).toEqual(["Red", "Orange", "Green", "Blue", "Purple", "Pink", "Your color"]);
  for (const c of COLORS) expect.soft(c.onTop, c.value).toBe(readableOn(c.value));
});

test("what you pick in the menu goes to the same places in a sheet, in the files for later pages, and in the font", async () => {
  const files = make(), { PARTS, COLORS } = await partsOf(files), { apply, colors, NOTHING, tidy } = await switchesOf(files), put: { css?: string; files?: string[] }[] = [];
  let rules: { css: string[] }[] = [];
  Object.assign(globalThis, { chrome: { runtime: { getManifest: () => ({}) }, scripting: { getRegisteredContentScripts: async () => rules, registerContentScripts: async (x: typeof rules) => { rules = x; }, updateContentScripts: async (x: typeof rules) => { rules = x; }, insertCSS: async (x: (typeof put)[number]) => { put.push(x); }, removeCSS: async () => {} }, tabs: { query: async () => [{ id: 1 }] }, webNavigation: { getAllFrames: async () => [{ frameId: 0, url: "https://other.example/", documentId: "x" }] } } });
  const before = tidy(), now = { ...before, off: ["typos"], look: { cuss: "bar", slop: "highlight" }, color: { slop: "#2b87ff" }, mono: true };
  await apply(before, NOTHING); put.length = 0; await apply(now, before);
  expect(rules[0].css).toEqual(["font.css", "look/mono.css", "look/cuss.bar.css", "look/slop.highlight.css", "off/typos.css"]);
  for (const file of rules[0].css.slice(1)) { expect.soft(pick(files, file), file).toBeDefined(); expect.soft(put[0].css).toContain(pick(files, file).match(/--.*!important;/)![0]); }
  expect(put).toHaveLength(2);
  expect(put[1].css).toBe(colors(now, "Supercase Everywhere", "Supercase Everywhere Mono", "Supercase Everywhere Code"));
  // The numbers in that sheet are the places in the font's own palette. Without any changes, it says what is there already.
  const font = palette(buildFont(loadBase("sans"), { parts: ALL.map(({ id }) => ({ id })), everyLook: true })), said = (css: string) => [...css.matchAll(/(\d+) (#[0-9a-f]{6})/g)].map(([, at, c]) => [Number(at), c]);
  for (const [at, c] of said(colors(before, "x"))) expect.soft([at, font[at as number]]).toEqual([at, c]);
  expect(colors({ ...before, color: { slop: "#123456" } }, "x"), "a color that isn't in the menu").toBe(colors(before, "x"));
  const slop = PARTS.find((p) => p.id === "slop")!.ink!;
  expect(said(colors(now, "x")).filter(([at]) => at === slop || at === slop + 1)).toEqual([[slop, "#2b87ff"], [slop + 1, COLORS.find((c) => c.title === "Blue")!.onTop]]);
});

test("your own words are only in the extension when you ask for it", async () => {
  // How many of them are in the fonts. None, if you didn't ask for it, or if the font can't mark any of them.
  const more = { words: 'zebra"];alert(1)//, </script>, x*, дом', on: { own: true, cuss: true }, wordsOnline: true };
  for (const own of [0, 1, 3]) for (const [f, body] of Object.entries(make(more, undefined, own))) expect.soft(body, f).not.toMatch(own ? /zebra|alert|дом/ : /zebra|alert|дом|cv05/);
  expect(pick(make(more), "HOW-TO-INSTALL.txt")).toContain("Your own words are not in here");
  const files = make({ ...more, look: { own: "ink" }, colour: { own: "#123456" } }, undefined, 3), { PARTS, START } = await partsOf(files);
  expect(Object.keys(files)).toHaveLength(40);
  // They keep the look and the color they were made with, so the menu has nothing to pick for them.
  expect(PARTS.at(-1)).toEqual({ id: "own", title: "Your own words", eg: "3 words", tag: "cv05", name: "--supercase-own", off: '"cv05" 1', looks: [{ id: "ink", title: "Color", set: '"cv05" 0', tinted: true }], color: "#123456" });
  expect((await partsOf(make(more, undefined, 1))).PARTS.at(-1)!.eg).toBe("1 word");
  expect(START).toMatchObject({ look: {}, color: {} });
  expect(START.off).not.toContain("own");
  expect(pick(files, "HOW-TO-INSTALL.txt")).toContain("Your own words are in here too");
});

test("web fonts are only packed behind a policy that lets code be made and nothing else", () => {
  const ours = headersFor("/assets/pack.worker-DvFw_AZv.js")["content-security-policy"], page = headersFor("/")["content-security-policy"];
  for (const good of [ours, ours.toUpperCase(), `${ours};`, `${page}, ${ours}`, "script-src 'unsafe-eval';default-src 'none'", "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'", "default-src 'none'"]) expect.soft(onlyMakesCode(good), good).toBe(true);
  for (const bad of [
    null, "", page, "default-src 'self'; script-src 'unsafe-eval'", "script-src 'unsafe-eval'", "script-src 'unsafe-eval'; connect-src 'none'",
    // These all say default-src 'none', which was all the page used to look for.
    "default-src 'none'; script-src 'unsafe-eval'; connect-src *", "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'", "default-src 'none'; script-src 'unsafe-eval' https:", "default-src 'none'; script-src-elem *", "default-src 'none'; worker-src blob:",
    "default-src 'none'; script-src 'unsafe-eval'; report-uri https://evil.example", "default-src 'none'; script-src 'unsafe-eval'; report-to evil", "default-src 'none' https://evil.example", "default-src *; default-src 'none'", "x-default-src 'none'", "default-src 'none'; img-src data:",
  ]) expect.soft(onlyMakesCode(bad), String(bad)).toBe(false);
});

test("the notices name everything that ends up in the finished page, with its version and licence", () => {
  const notices = readFileSync("public/NOTICES.txt", "utf8"), flat = (s: string) => s.replace(/\s+/g, " ");
  for (const name of Object.keys(JSON.parse(readFileSync("package.json", "utf8")).dependencies)) {
    const { version } = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8")), [owner, terms] = readFileSync(`node_modules/${name}/LICENSE`, "utf8").match(/^Copyright.*$|^Permission[^]*$/gm)!;
    for (const part of [`${name} ${version}`, owner, flat(terms).trim()]) expect.soft(flat(notices)).toContain(part);
  }
  for (const inside of ["the WOFF2 Authors", "the Brotli Authors", "Emscripten authors", "OFL.txt"]) expect.soft(notices).toContain(inside);
});
