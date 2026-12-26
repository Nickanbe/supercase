// Makes the extension for the Chrome Web Store. It is the one that the page makes when you change nothing, except that it starts without any
// website and asks where it may work. Usage: node tools/store.mjs. It writes store/supercase-<version>.zip, and the same files in store/supercase
// to try out. That folder belongs to this script, so it starts over every time.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { build } from "vite";

// That website sends everyone on to "www.", so that is where the page really is.
const HOME = "https://nickbeaird.com/supercase", PAGE = "https://www.nickbeaird.com/supercase", OUT = "store", dir = join(OUT, "supercase");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

// The page, and what you get when you click "Chrome extension" on it. Its address is in there, because the extension leaves that page alone.
process.env.SITE = HOME;
await build({ logLevel: "warn", build: { outDir: join(OUT, "page") } });
const b = await chromium.launch(), p = await b.newPage({ acceptDownloads: true }), TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
await p.route("**/*", (r) => {
  const path = join(OUT, "page", new URL(r.request().url()).pathname.replace("/supercase", "").replace(/\/$/, "/index.html"));
  return r.request().url().startsWith(PAGE) && existsSync(path) ? r.fulfill({ path, contentType: TYPES[extname(path)] ?? "application/octet-stream" }) : r.abort();
});
await p.goto(`${PAGE}/`);
const [zip] = await Promise.all([p.waitForEvent("download", { timeout: 60_000 }), p.click("[data-get=extension]")]);
await zip.saveAs(join(OUT, "page.zip"));

// The store wants the picture of an icon to be 96 wide, with nothing around it up to 128.
const icon = await b.newPage({ viewport: { width: 128, height: 128 } });
await icon.setContent(`<style>body { margin: 16px } img { display: block }</style><img width="96" src="data:image/svg+xml,${encodeURIComponent(readFileSync("src/extension/icon.svg", "utf8"))}">`);
execFileSync("unzip", ["-q", join(OUT, "page.zip"), "-d", OUT]);
execFileSync("mv", [join(OUT, "Supercase-chrome"), dir]);
await icon.screenshot({ path: join(dir, "icons/128.png"), omitBackground: true });
await b.close();

// What is different about it. The store gives it an ID of its own, so the key has to go. Asking for "activeTab" costs no question: it lets the
// menu see which website you are on when you click its icon.
const { key, host_permissions, ...same } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
writeFileSync(join(dir, "manifest.json"), JSON.stringify({
  ...same, name: "Supercase", homepage_url: HOME,
  description: "One font that blurs passwords and cuss words, fixes typos and underlines AI slop on any website. You pick what it does.",
  permissions: ["activeTab", ...same.permissions.filter((x) => x !== "webNavigation")], optional_permissions: ["webNavigation"], optional_host_permissions: host_permissions,
}, null, 2));
for (const f of ["welcome.html", "welcome.css"]) copyFileSync(`src/extension/${f}`, join(dir, f));
rmSync(join(dir, "HOW-TO-INSTALL.txt")); // the store does that

// In the same order and with the same date, so that the same files make the same package.
const files = readdirSync(dir, { recursive: true }).filter((f) => statSync(join(dir, f)).isFile()).sort();
for (const f of files) utimesSync(join(dir, f), new Date("2026-01-01T12:00:00"), new Date("2026-01-01T12:00:00"));
const name = `supercase-${same.version}.zip`;
execFileSync("zip", ["-q", "-9", "-X", join("..", name), ...files], { cwd: dir });
for (const x of ["page", "page.zip"]) rmSync(join(OUT, x), { recursive: true, force: true });
console.log(`${OUT}/${name}: ${files.length} files, ${(statSync(join(OUT, name)).size / 1e6).toFixed(1)} MB`);
