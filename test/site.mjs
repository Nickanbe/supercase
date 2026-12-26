// Serves the finished page on this computer the way the real host will, with the headers from vercel.json.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { headersFor } from "../tools/host.mjs";

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf", ".txt": "text/plain" };

/** BUILD=some/folder tests a build that is not in dist. */
const { WEBSITE, BUILD = "dist" } = process.env;
/** The folder the page is in. */
export const FOLDER = WEBSITE ? "/supercase/" : "/";

/** A server on a free port. `extra` adds made-up files, and `asked` lists every path anyone asked for. */
export async function serve(extra = {}) {
  const asked = [], server = createServer((q, r) => {
    const { pathname } = new URL(q.url, "http://localhost"), there = join(WEBSITE ?? BUILD, pathname), path = existsSync(there) && statSync(there).isDirectory() ? join(there, "index.html") : there;
    asked.push(pathname);
    const body = extra[pathname] ?? (existsSync(path) && statSync(path).isFile() ? readFileSync(path) : undefined);
    r.writeHead(body === undefined ? 404 : 200, { "content-type": TYPES[extname(pathname)] ?? "text/html", ...headersFor(pathname) });
    r.end(q.method === "HEAD" ? undefined : body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  server.unref(); // it should not keep a finished test alive
  return { home: `http://127.0.0.1:${server.address().port}${FOLDER}`, asked };
}
export const site = await serve();

/** Tests that draw in a box of their own find nothing when that box is in the wrong font. So this makes sure. */
export async function wearing(page, selector) {
  const fonts = await page.evaluate((q) => [...document.querySelectorAll(q)].map((x) => getComputedStyle(x).fontFamily), selector);
  if (!fonts.length || !fonts.every((f) => f.includes("SupercaseLive"))) throw new Error(`${selector} is not in the live font: ${fonts}`);
}

/** Opens the page, waits for the live font and reports anything the browser complains about. */
export async function open(page, { hash = "", home = site.home, complain }) {
  page.on("console", (m) => { if (m.type() === "error") complain(m.text()); });
  page.on("pageerror", (e) => complain(e.message));
  await page.goto(home + hash);
  await page.waitForFunction(() => document.querySelector("#text")?.style.fontFamily.includes("SupercaseLive"), null, { timeout: 30_000 });
}
