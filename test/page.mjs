// Opens the finished page, takes pictures of it, checks that hidden text stays hidden, tries every download and other people's links, tries
// to break out of the packer, and loads the Chrome extension into a real browser to see what websites can find out from it.
import { chromium, firefox, webkit } from "playwright";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { availableParallelism } from "node:os";
import { DEBUG, openPopup } from "./popup.mjs";
import { FOLDER, open, serve, site, wearing } from "./site.mjs";

const OUT = process.env.OUT ?? "test/out/page";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? "  ok  " : "  FAIL", what); };
const complain = (name) => (m) => check(false, `${name}: ${m.slice(0, 300)}`);

/** For everything that is not about the movement itself. */
const CALM = { reducedMotion: "reduce" };

async function look(name, viewport, more = {}) {
  const b = await chromium.launch(), p = await b.newPage({ viewport, deviceScaleFactor: 2, ...CALM, ...more });
  await open(p, { complain: complain(name) });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${name}.png` });
  await b.close();
}

/** Open the box for your own words. */
const openOwn = (p) => p.locator(".part", { hasText: "Your own words" }).locator(".now").click();

/** A change is saved at once, and the new link for it follows 400 ms later. Timers in a page go off in order, so this one comes after that, on any computer. */
const later = (p) => p.evaluate(() => new Promise((done) => setTimeout(done, 450)));

async function download(p, kind, folder) {
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 60_000 }), p.click(`[data-get=${kind}]`)]), file = `${OUT}/${folder}/${d.suggestedFilename()}`;
  await d.saveAs(file);
  return file;
}

/** An answer opens, and then the page scrolls until all of it shows. On a slow computer that takes a while. */
const inView = (p, what) => p.waitForFunction((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && r.height > 10 && r.top >= 0 && r.bottom <= innerHeight; }, what, { timeout: 15_000 }).then(() => true, () => false);

async function downloads(name, type) {
  const b = await type.launch(), p = await b.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } });
  await open(p, { complain: complain(name) });
  const places = () => p.evaluate(() => ["#text", "#parts", ".pills"].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().y + scrollY)).join()), before = await places();
  for (const kind of ["ttf", "woff2", "extension"]) {
    const t = Date.now(), file = await download(p, kind, name), size = readFileSync(file).length, head = readFileSync(file).subarray(0, 4).toString("latin1");
    check({ ttf: "\0\x01\0\0", woff2: "wOF2", extension: "PK\x03\x04" }[kind] === head, `${name}: ${file.split("/").pop()}, ${Math.round(size / 1024)} KB in ${Date.now() - t} ms`);
  }
  // Back and forth, because one answer closes while the next one opens.
  const seen = [];
  for (const [kind, last] of [["ttf", "#with-font[open] p:last-child"], ["extension", "#with-extension[open] li:last-child"], ["woff2", "#with-font[open] p:last-child"], ["extension", "#with-extension[open] li:last-child"], ["ttf", "#with-font[open] p:last-child"]]) {
    await p.evaluate(() => scrollTo(0, 0)); await download(p, kind, name);
    seen.push(await inView(p, last));
  }
  check(!seen.includes(false) && (await p.locator("details[open]").count()) === 1 && (await places()) === before, `${name}: what to do next opens by itself and comes into view every time, and nothing above it moves${seen.includes(false) ? ` (${seen})` : ""}`);
  await b.close();
}

/** The packer may make code and nothing else. A stand-in at an address like its own tries every way out, and the server lists what got through. */
async function packer(name, type) {
  const probe = `const out = {}, ways = {
    fetch: () => fetch("/leak-fetch"), import: () => import("/leak-import.js"), scripts: () => importScripts("/leak-scripts.js"),
    request: () => new Promise((done, fail) => { const x = new XMLHttpRequest(); x.onload = done; x.onerror = fail; x.open("GET", "/leak-request"); x.send(); }),
    socket: () => new Promise((done, fail) => { const s = new WebSocket(location.origin.replace("http", "ws") + "/leak-socket"); s.onopen = done; s.onerror = fail; }),
    events: () => new Promise((done, fail) => { const s = new EventSource("/leak-events"); s.onopen = done; s.onerror = fail; }),
    worker: () => new Promise((done, fail) => { const w = new Worker("/leak-worker.js"); w.onmessage = done; w.onerror = fail; }),
  };
  (async () => {
    try { out.code = new Function("return 6 * 7")() === 42 && !!new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); } catch { out.code = false; }
    await Promise.all(Object.entries(ways).map(async ([k, go]) => { try { await Promise.race([go(), new Promise((_, no) => setTimeout(no, 1500))]); out[k] = "got out"; } catch { out[k] = "blocked"; } }));
    postMessage(out);
  })();`;
  const leaks = Object.fromEntries(["fetch", "import.js", "scripts.js", "request", "events", "worker.js"].map((x) => [`/leak-${x}`, "postMessage(1)"]));
  const site = await serve({ [`${FOLDER}assets/pack.worker-probe.js`]: probe, [`${FOLDER}assets/other-probe.js`]: probe, ...leaks }), b = await type.launch();
  const p = await b.newPage(), run = (path, kind) => p.evaluate(([path, type]) => new Promise((done, fail) => { const w = new Worker(path, { type }); w.onmessage = (e) => done(e.data); w.onerror = (e) => fail(new Error(e.message ?? "did not start")); }), [path, kind]);
  await p.goto(site.home);
  for (const kind of ["module", "classic"]) {
    site.asked.length = 0;
    const { code, ...ways } = await run(`${FOLDER}assets/pack.worker-probe.js`, kind), out = Object.keys(ways).filter((k) => ways[k] !== "blocked"), leaked = site.asked.filter((x) => x.includes("leak"));
    check(code && !out.length && !leaked.length, `${name}: a ${kind} worker with the packer's header can make code, and none of ${Object.keys(ways).length} ways out work${out.length || leaked.length ? `, except ${[...out, ...leaked].join(", ")}` : ""}`);
  }
  // The same file without that header does get out, so the check above means something.
  site.asked.length = 0;
  const free = await run(`${FOLDER}assets/other-probe.js`, "module");
  check(!free.code && site.asked.includes("/leak-fetch"), `${name}: the same worker under another name can't make code, but does get out`);
  await b.close();
}

/**
 * What is hidden must look the same whatever it says. Change every letter and digit under it, and the picture may not change at all.
 * A first digit stays, because it decides what kind of number this is, and so do the x in "x123" and the %40 that stands for @. Playwright adds a style of its own to take a picture, which
 * the page's policy would block.
 */
async function hides(name, type) {
  const b = await type.launch(), p = await b.newPage({ viewport: { width: 1000, height: 2240 }, bypassCSP: true }), lines = readFileSync("test/hidden.txt", "utf8").split("\n").slice(3).filter((l) => l.includes("‹"));
  await open(p, { complain: complain(name) });
  await p.evaluate(() => {
    const box = document.createElement("div");
    box.id = "box";
    Object.assign(box.style, { position: "fixed", inset: "0", padding: "10px", background: "#000", color: "#fff", whiteSpace: "pre", font: `16px/22px ${document.querySelector("#text").style.fontFamily}` });
    document.body.append(box);
  });
  await wearing(p, "#box");
  const picture = async (text) => { await p.evaluate((t) => { document.querySelector("#box").textContent = t; }, text); return (await p.screenshot()).toString("base64"); };
  const next = (s, set) => set[(set.indexOf(s) + 1) % set.length], abc = "abcdefghijklmnopqrstuvwxyz", plain = (l) => l.replace(/[‹›]/g, "");
  const other = (l) => l.replace(/‹(.*?)›/g, (_, x) => x.replace(/%40|(?<=\d)x(?=\d)|[A-Za-z]|(?<!^)\d/g, (c) => (c.length > 1 || (c === "x" && /\dx\d/.test(x)) ? c : next(c, [abc, abc.toUpperCase(), "0123456789"].find((set) => set.includes(c))))));
  const seen = [];
  // A hundred lines fit in one picture.
  for (let i = 0; i < lines.length; i += 100) {
    const some = lines.slice(i, i + 100), same = (await picture(some.map(plain).join("\n"))) === (await picture(some.map(other).join("\n")));
    if (!(await p.evaluate(() => { const b = document.querySelector("#box"); return b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight; }))) check(false, `${name}: some lines don't fit in the picture`);
    if (!same) for (const l of some) if ((await picture(plain(l))) !== (await picture(other(l)))) seen.push(l);
  }
  check(lines.length > 170 && !seen.length, `${name}: the picture gives away nothing in ${lines.length} lines with passwords and private details${seen.map((l) => `\n         but it does in: ${l}`).join("")}`);
  check((await picture("hunter2222")) !== (await picture(other("‹hunter2222›"))), `${name}: it does show the same words when there is nothing to hide`);
  await b.close();
}

async function settings() {
  const b = await chromium.launch(), c = await b.newContext(CALM), fresh = async (hash) => { const p = await c.newPage(); await open(p, { hash, complain: complain("settings") }); return p; };
  const saved = (p) => p.evaluate(() => localStorage.getItem("supercase")), on = (p) => p.locator(".part > :checked").count(), said = (p) => p.locator("#said").textContent();
  const mine = await fresh("");
  check((await saved(mine)) === null, "opening the page saves nothing");
  await mine.locator(".part > label", { hasText: "Code colors" }).click(); await later(mine);
  const before = await saved(mine), shared = await fresh("#font=mono&mix=cuss.line");
  check(before !== null && (await on(shared)) === 1 && (await saved(shared)) === before, "a shared link shows its own mix and leaves the saved one alone");
  await shared.locator(".part > label", { hasText: "Spam" }).click();
  check((await saved(shared)) !== before, "changing something does save");

  await openOwn(mine);
  const area = mine.locator(".opts textarea"), limits = await area.evaluate((a) => [a.maxLength, a.autocomplete, a.autocapitalize].join(" "));
  check(limits === "20000 off none", `the box for your own words has limits: ${limits}`);
  await mine.keyboard.type("bitcoin");
  check((await area.inputValue()) === "bitcoin", "the box is ready to type in as soon as it opens");
  check(!(await mine.evaluate(() => location.hash)).includes("bitcoin"), "your own words are not in the link");

  // Things that go wrong on the way here, with nothing saved by the tabs above.
  const lenient = await (await b.newContext(CALM)).newPage();
  await open(lenient, { complain: () => {} });
  await lenient.route("**/assets/mono-*.ttf", (r) => r.abort(), { times: 1 });
  await lenient.click("[data-kind=mono]");
  await lenient.waitForFunction(() => document.querySelector("#said").textContent.includes("did not load"));
  check((await worn(lenient)).includes("SupercaseLive"), "when a font can't be made, the text keeps the last one, so that nothing hidden comes out");
  await lenient.click("[data-kind=sans]"); await lenient.click("[data-kind=mono]");
  await lenient.waitForFunction(() => !document.querySelector("#said").textContent);
  check(true, "a file that did not load is asked for again");
  await lenient.route("**/assets/*.ttf", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }));
  await lenient.reload();
  await lenient.waitForFunction(() => document.querySelector("#said").textContent.includes("did not load properly"));
  check(await lenient.evaluate(() => document.querySelector("#text").readOnly), "a web page in place of the letters is refused, and nobody can type before there is a font to hide it");
  await lenient.unroute("**/assets/*.ttf"); await lenient.reload();
  let started = 0;
  lenient.on("worker", () => started++);
  for (const policy of [undefined, "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'"]) {
    await lenient.route("**/pack.worker-*", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "", headers: policy ? { "content-security-policy": policy } : {} }));
    await lenient.click("[data-get=woff2]");
    await lenient.waitForFunction(() => document.querySelector("#said").textContent.includes("safety header"));
    check(!started, `with ${policy ? "a weaker" : "no"} header on the packer, the packer never starts: “${await said(lenient)}”`);
    await lenient.unroute("**/pack.worker-*"); await lenient.click("[data-kind=mono]"); await lenient.waitForFunction(() => !document.querySelector("#said").textContent);
  }
  await b.close();
}

/** Two tabs of one browser, a browser that keeps only some of it, and things that happen at a bad moment. */
async function tabs() {
  const b = await chromium.launch(), fresh = async (script) => { const c = await b.newContext({ acceptDownloads: true, ...CALM }); if (script) await c.addInitScript(script); return c; };
  const visit = async (c, more = {}) => { const p = await c.newPage(); await open(p, { complain: complain("tabs"), ...more }); return p; };
  const own = (p) => p.locator(".part", { hasText: "Your own words" }), tick = (p) => own(p).locator(".opts label").click(), says = (p, end) => p.waitForFunction((end) => { const x = document.querySelector("#going").textContent; return end ? x.endsWith(end) : !x; }, end, { timeout: 5000 }).then(() => true, () => false);
  const add = async (p) => { await openOwn(p); await own(p).locator("textarea").fill("bitcoin"); await says(p, "only."); }, clear = (p) => own(p).getByRole("button", { name: "clear them" }).click(), kept = (p) => p.evaluate(() => localStorage.getItem("supercase"));
  const full = (p) => p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  const inside = async (p, folder) => { const zip = await download(p, "extension", folder); execFileSync("unzip", ["-q", "-o", zip, "-d", `${OUT}/${folder}`]); return !readFileSync(`${zip.replace(/\.zip$/, "")}/HOW-TO-INSTALL.txt`, "utf8").includes("words are not in here"); };

  const c = await fresh(), one = await visit(c); await add(one); await tick(one); await later(one);
  const two = await visit(c), had = await says(two, "every download."); await tick(one);
  check(had && (await says(two, "only.")), "tabs: take back in one tab that your words may go online, and the other one says so too");
  await tick(one); await later(one); const three = await visit(c), again = await says(three, "every download."); await full(one); await clear(one);
  check(again && (await kept(one)) === null && (await says(three, "")) && !(await inside(three, "tabs/cleared")), "tabs: “clear them” clears them in the other tab too when the browser has no room left to write anything");

  // Not every tab hears about it right away.
  const deaf = await fresh(() => addEventListener("storage", (e) => e.stopImmediatePropagation())), four = await visit(deaf); await add(four); await tick(four); await later(four);
  const five = await visit(deaf), knew = await says(five, "every download."); await clear(four); await later(four); const still = await says(five, "every download.");
  check(knew && still && !(await inside(five, "tabs/deaf")) && (await says(five, "")), "tabs: and a tab that didn’t hear about it looks again when you click a download");

  // No room left to save anything. Then an older yes must not come back later, and words that nobody can take back in another tab stay out of what goes online.
  const tight = await fresh(), six = await visit(tight); await add(six); await tick(six); await later(six); const yes = await says(six, "every download."); await full(six); await tick(six);
  const left = await kept(six), seven = await visit(tight), rest = await own(seven).locator("textarea").inputValue();
  check(yes && left === null && !rest && !(await inside(seven, "tabs/tight")), "tabs: take back that your words may go online while the browser has no room to save that, and they are not back on your next visit");
  const crowd = await fresh(), eight = await visit(crowd); await add(eight); await tick(eight); await later(eight); const nine = await visit(crowd), knows = await says(nine, "every download."); await full(nine); await openOwn(nine); await own(nine).locator("textarea").fill("bitcoin, zebra");
  const only = await says(nine, "only."), why = await own(nine).locator("[role=status]").textContent(); await clear(eight); await later(eight);
  check(knows && only && why.includes("only go into “Download font”") && !(await inside(nine, "tabs/crowd")), `tabs: words that can't be saved stay out of the extension, and the page says so: “${why}”`);

  const same = await visit(await fresh()), on = () => same.locator("#on-own").isChecked(), live = () => same.waitForFunction(() => document.querySelector("#text")?.style.fontFamily.includes("SupercaseLive")); await add(same); await later(same);
  const link = await same.evaluate(() => location.href), mine = await on(); await same.reload(); await live(); const reloaded = await on(); await same.goto("about:blank"); await same.goto(link); await live(); const opened = await on(); await same.reload(); await live();
  check(mine && reloaded && !opened && !(await on()) && (await kept(same)).includes("bitcoin"), "tabs: your own link, opened again in the same tab, counts as somebody else's, after a reload too");

  // Somebody's link, pasted at a bad moment. The page may not write its own link over it, and it never counts as yours.
  const PASTED = "#font=mono&mix=spam", paste = (p) => p.evaluate((h) => { location.hash = h; }, PASTED);
  for (const [when, at] of [
    ["while the page is busy with a flip", async (p) => { const busy = p.evaluate(() => { document.querySelector("#on-spam").click(); for (const end = performance.now() + 600; performance.now() < end; ); }); await p.waitForTimeout(100); await Promise.all([busy, paste(p)]); }],
    ["and a flip before it has loaded", async (p) => { await p.evaluate(() => addEventListener("hashchange", () => setTimeout(() => document.querySelector("#on-slop").click(), 60))); await paste(p); }],
  ]) {
    const p = await visit(await fresh()); await add(p); await later(p); await p.route("**/*", async (r) => { if (r.request().isNavigationRequest()) await new Promise((done) => setTimeout(done, 250)); await r.continue(); });
    const loaded = p.waitForEvent("load", { timeout: 20_000 }); await at(p); await loaded; await p.waitForFunction(() => document.querySelector("#text")?.style.fontFamily.includes("SupercaseLive"));
    const now = await p.evaluate(() => [location.hash, document.querySelector("[data-kind=mono]").ariaPressed, ...[...document.querySelectorAll(".part > :checked")].map((x) => x.id)].join(" "));
    check(now === `${PASTED} true on-spam`, `tabs: a link pasted over the page you have open, ${when}: it opens as it is, without your own words${now === `${PASTED} true on-spam` ? "" : `: ${now}`}`);
  }

  // The other letters don't load, and then you switch a part on.
  const torn = await visit(await fresh(), { hash: "#font=sans&mix=private", complain: () => {} }), words = torn.locator("#text"), message = () => torn.locator("#said").textContent(); await torn.route("**/assets/mono-*.ttf", (r) => r.abort());
  await words.fill("holy shit"); await torn.click("[data-kind=mono]"); await torn.waitForFunction(() => document.querySelector("#said").textContent.includes("did not load")); await words.blur();
  const plain = await words.screenshot(), was = await worn(torn); await torn.locator(".part > label", { hasText: "Cuss words" }).click(); await torn.waitForFunction((was) => getComputedStyle(document.querySelector("#text")).fontFamily !== was, was, { timeout: 5000 }).catch(() => {}); await torn.mouse.move(0, 0); await torn.waitForTimeout(400);
  check(!(await words.screenshot()).equals(plain) && (await message()).includes("did not load") && (await words.isEditable()), "tabs: when the other letters don't load, a part you switch on still works, in the letters that are there");

  // The other letters take a long time. What you switch on until then has to work already.
  const lazy = await visit(await fresh(), { hash: "#font=sans&mix=private" }), box = lazy.locator("#text"), hold = {}; hold.wait = new Promise((go) => { hold.go = go; }); await lazy.route("**/assets/mono-*.ttf", async (r) => { await hold.wait; await r.continue(); });
  const look = async (t) => { await box.fill(t); await box.blur(); await lazy.mouse.move(0, 0); await lazy.waitForTimeout(250); return box.screenshot(); }, alike = async () => (await look("password: newly123")).equals(await look("password: other456")), mono = () => box.evaluate((x) => x.hasAttribute("data-mono"));
  const without = await alike(), first = await worn(lazy); await lazy.click("[data-kind=mono]"); await lazy.locator(".part > label", { hasText: "Keys and passwords" }).click(); await lazy.waitForFunction((was) => getComputedStyle(document.querySelector("#text")).fontFamily !== was, first, { timeout: 15_000 }).catch(() => {});
  const early = [await alike(), await mono()]; hold.go(); await lazy.waitForFunction(() => document.querySelector("#text").hasAttribute("data-mono"));
  check(!without && early.join() === "true,false" && (await alike()), "tabs: while the other letters are still on their way, a part you switch on already works, in the letters that are there");

  // The page opens with a little show. Whatever you click during that has to stay that way.
  const quick = await (await b.newContext()).newPage(); await open(quick, { complain: complain("tabs") }); await quick.click("#peek"); await quick.waitForTimeout(1800);
  check((await quick.evaluate(() => getComputedStyle(document.querySelector("#text")).fontFeatureSettings.match(/cv\d\d/g)?.length)) === 10, "tabs: “Show what’s really typed” stays on when you click it while the page is still opening");
  await b.close();
}
/** The history of a tab knows which links this page wrote. A link that someone pastes there can come from anyone, even if it is your own. */
async function back(name, type) {
  const b = await type.launch(), p = await (await b.newContext(CALM)).newPage(); await open(p, { complain: complain(name) });
  const live = () => p.waitForFunction(() => document.querySelector("#text")?.style.fontFamily.includes("SupercaseLive")), on = async () => { await live(); return p.evaluate(() => `${document.querySelector("#on-own").checked} ${document.querySelector("[data-kind=mono]").ariaPressed}`); };
  const loads = async (what, x) => { await Promise.all([p.waitForEvent("load"), p.evaluate(what, x)]); return on(); }, paste = (x) => loads((x) => { location.hash = x; }, x), goBack = () => loads(() => { history.back(); });
  await openOwn(p); await p.locator(".part", { hasText: "Your own words" }).locator("textarea").fill("bitcoin"); await later(p);
  const link = await p.evaluate(() => location.hash), seen = [await loads(() => { location.reload(); }), await paste("#font=mono&mix=spam"), await paste(link), await goBack(), await goBack()];
  check(seen.join() === "true false,false true,false false,false true,true false", `${name}: your own mix is still yours after a reload and with the Back button, and not when its link is pasted: ${seen.join(", ")}`);
  await b.close();
}
const worn = (p) => p.evaluate(() => getComputedStyle(document.querySelector("#text")).fontFamily);

/** Your own words are yours. Somebody else's link must not switch them on, and nothing may take them online unless you said so. */
async function links() {
  const b = await chromium.launch(), context = () => b.newContext({ acceptDownloads: true, ...CALM }), home = await context(), stranger = await context();
  const visit = async (c, hash = "") => { const p = await c.newPage(); await open(p, { hash, complain: complain("links") }); return p; };
  const part = (p, title) => p.locator(".part", { hasText: title }), own = (p) => part(p, "Your own words"), going = (p) => p.locator("#going").textContent();
  const state = (p) => p.evaluate(() => { const own = [...document.querySelectorAll(".part")].find((x) => x.textContent.includes("Your own words")); return { on: own.querySelector("#on-own").checked, words: own.querySelector("textarea").value, online: own.querySelector(".opts input").checked }; });
  const saved = (p) => p.evaluate(() => localStorage.getItem("supercase")), hash = (p) => p.evaluate(() => location.hash);
  const guide = (zip, folder) => { execFileSync("unzip", ["-q", "-o", zip, "-d", `${OUT}/${folder}`]); return readFileSync(`${zip.replace(/\.zip$/, "")}/HOW-TO-INSTALL.txt`, "utf8"); };

  const mine = await visit(home);
  await openOwn(mine); await own(mine).locator("textarea").fill("bitcoin, Project Falcon, дом");
  await mine.waitForFunction(() => document.querySelector("#going").textContent);
  check((await going(mine)) === "2 words of your own go into “Download font” only." && (await own(mine).innerText()).includes("1 of these is left out"), `before any download the page says which words go where: “${await going(mine)}”`);
  await own(mine).locator(".opts label").click();
  await mine.keyboard.press("Escape");
  await part(mine, "AI slop").locator(".now").click();
  await part(mine, "AI slop").locator("input[type=color]").fill("#ff0000");
  await later(mine);
  check((await going(mine)) === "2 words of your own go into every download.", "and that changes with the switch for it");
  const link = await hash(mine), was = await saved(mine), before = await state(mine);
  check(/,slop\.\.ff0000,/.test(link) && !/own|bitcoin|falcon/i.test(link), `the link has your colours, and nothing about your own words: ${link}`);
  await mine.reload(); await mine.waitForFunction(() => document.querySelector("#going").textContent);
  check(before.on && before.online && JSON.stringify(await state(mine)) === JSON.stringify(before) && (await hash(mine)) === link, "after a reload your own words are still on");

  const theirs = `${link.replace("cuss", "cuss.bar")},own.blur`, opened = await visit(home, theirs), seen = await state(opened);
  check(!seen.on && !seen.online && seen.words === before.words && !(await going(opened)) && (await saved(opened)) === was, "somebody else's link leaves your own words off, and what you saved alone");
  const [here, there] = await Promise.all([download(opened, "ttf", "links/here"), visit(stranger, theirs).then((p) => download(p, "ttf", "links/there"))]);
  check(readFileSync(here).equals(readFileSync(there)), "and makes exactly the same font for you as for someone who never saved a word");
  check(guide(await download(opened, "extension", "links/theirs"), "links/theirs").includes("words are not in here"), "and an extension without your words");
  await own(opened).locator(".what").click();
  await opened.waitForFunction(() => document.querySelector("#going").textContent);
  check((await going(opened)).includes("only"), "switching them on there doesn't put them online");
  await opened.evaluate(() => { location.hash = "#font=mono&mix=spam"; });
  await opened.waitForFunction(() => document.querySelector("[data-kind=mono]").ariaPressed === "true" && document.querySelectorAll(".part > :checked").length === 1);
  check(true, "a link pasted over the page you have open works too");

  // The same link in a new tab may have come from anyone, even if it is your own.
  const again = await visit(home, link), same = await state(again);
  check(!same.on && !same.online && !(await going(again)) && (await saved(again)) !== null, "your own link in a new tab counts as somebody else's");

  // Two tabs of your own. What you clear in one has to stay gone, whatever you do in the other.
  await openOwn(mine); if (!(await state(mine)).online) await own(mine).locator(".opts label").click(); await later(mine);
  const older = await visit(home), had = await state(older), use = (p) => p.locator(".part > label", { hasText: "Spam" }).click();
  await own(mine).getByRole("button", { name: "clear them" }).click(); await later(mine);
  check((await state(mine)).words === "" && !/bitcoin|falcon/i.test(await saved(mine)) && !(await going(mine)), "“clear them” clears them from the box and from this browser");
  await older.waitForFunction(() => !document.querySelector(".opts textarea").value, null, { timeout: 5000 }).catch(() => {}); await use(older); await later(older);
  const now = await state(older); await older.reload(); await older.waitForFunction(() => document.querySelector("#text")?.style.fontFamily.includes("SupercaseLive"));
  check(had.on && had.online && !now.words && !now.on && !now.online && !(await state(older)).words && !/bitcoin|falcon/i.test(await saved(older)), `and from every other tab, for good${had.on && had.online && !now.words ? "" : ` ${JSON.stringify([had, now])}`}`);
  await own(mine).locator("textarea").fill("zebra"); await mine.waitForFunction(() => document.querySelector("#going").textContent);
  check((await going(mine)) === "One word of your own goes into “Download font” only.", "the next words don't go online until you say so again");
  await own(mine).locator(".opts label").click(); await own(mine).locator("textarea").fill(""); await own(mine).locator("textarea").fill("apple"); await later(mine);
  check((await going(mine)).endsWith("only."), "and it is the same when you empty the box by hand");
  // A browser that has no room left, or doesn't want to keep anything.
  await mine.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await own(mine).locator("textarea").fill("apple, pear"); const full = await own(mine).locator("[role=status]").textContent();
  await own(mine).getByRole("button", { name: "clear them" }).click(); const gone = await saved(mine), calm = await own(mine).locator("[role=status]").textContent();
  await own(mine).locator("textarea").fill("plum"); await mine.evaluate(() => { localStorage.supercase = '{"words":"plum"}'; Storage.prototype.removeItem = () => { throw new DOMException("no", "SecurityError"); }; });
  await own(mine).getByRole("button", { name: "clear them" }).click(); const stuck = await own(mine).locator("[role=status]").textContent();
  check(full.includes("can’t save these") && gone === null && calm.includes("let go") === false && stuck.includes("didn’t let go"), `it says so when the browser can't save them, or won't delete them: “${full}” “${stuck}”`);

  // Change your mind while the files for a download are still on their way.
  const slow = await visit(await context()), hold = {}; hold.wait = new Promise((go) => { hold.go = go; }); hold.asked = new Promise((yes) => { hold.ask = yes; });
  await openOwn(slow); await own(slow).locator("textarea").fill("bitcoin");
  await slow.route("**/assets/mono-*.ttf", async (r) => { hold.ask(); await hold.wait; await r.continue(); });
  const zip = download(slow, "extension", "links/slow");
  await hold.asked; await openOwn(slow); await own(slow).locator(".opts label").click(); hold.go();
  check(guide(await zip, "links/slow").includes("words are not in here"), "a download holds what was picked at the click");

  // Safari refuses new links after a hundred in a short time.
  const busy = await context();
  await busy.addInitScript(() => { const real = history.replaceState.bind(history); window.links = 0; history.replaceState = (...x) => { window.links++; if (window.full) throw new DOMException("too many", "SecurityError"); real(...x); }; });
  const p = await visit(busy);
  await p.evaluate(() => { window.links = 0; const c = document.querySelector("input[type=color]"); for (let i = 0; i < 300; i++) { c.value = `#0000${i.toString(16).padStart(3, "0").slice(-2)}`; c.dispatchEvent(new Event("input")); } });
  await later(p);
  check((await p.evaluate(() => window.links)) === 1, "300 colours in a row make one new link");
  await openOwn(p); await own(p).locator("textarea").fill("bitcoin"); await p.evaluate(() => { window.full = true; }); await p.click("[data-kind=mono]"); await later(p); await p.reload();
  await p.waitForFunction(() => document.querySelector("#going").textContent);
  check((await state(p)).on && (await p.locator("[data-kind=mono]").getAttribute("aria-pressed")) === "true", "when the browser refuses a new link, everything is still saved and still yours");
  await b.close();
}

/** The questions under the buttons: closed until you ask, and one answer at a time. */
async function questions(name, type) {
  const b = await type.launch(), p = await b.newPage({ viewport: { width: 1440, height: 1300 } }), all = p.locator("summary");
  await open(p, { complain: complain(name) });
  /** Which answers show, once everything has come to rest. A closed one takes no room, and screen readers and the Tab key pass it by. */
  await p.evaluate(() => { window.moved = 0; document.querySelector(".ask").addEventListener("transitionrun", () => window.moved++); });
  const state = () => p.evaluate(async () => {
    const look = () => [...document.querySelectorAll("details")].map((d) => d.getBoundingClientRect().height).join();
    for (let was, calm = 0; calm < 15; ) { await new Promise(requestAnimationFrame); calm = was === (was = look()) ? calm + 1 : 0; }
    const { moved } = window; window.moved = 0;
    return { moved, shown: [...document.querySelectorAll("details")].map((d) => { const x = d.lastElementChild, seen = x.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true }) && x.getBoundingClientRect().height > 20; return seen === d.open && (d.open || d.getBoundingClientRect().height < 50) ? Number(d.open) : "?"; }).join("") };
  });
  const loose = await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT), out = []; for (let n; (n = w.nextNode()); ) if (n.data.trim() && !n.parentElement.closest("header, button, .pills a, label, details, [popover], textarea")) out.push(n.data.trim()); return out; });
  check(!loose.length && (await all.count()) === 5 && (await state()).shown === "00000", `${name}: five questions, all closed, and no other text around the buttons${loose.length ? `, except “${loose.join("” “")}”` : ""}`);
  const seen = []; let moved = 0;
  for (let i = 0; i < 5; i++) { await all.nth(i).click(); const s = await state(); seen.push(s.shown); moved += s.moved > 0; }
  await all.nth(4).click(); seen.push((await state()).shown);
  check(seen.join() === "10000,01000,00100,00010,00001,00000" && moved === 5, `${name}: a click opens an answer, closes the one before, and closes it again, and none of them jumps`);
  await all.nth(1).focus(); await p.keyboard.press("Enter"); const enter = (await state()).shown; await p.keyboard.press("Space");
  check(enter === "01000" && (await state()).shown === "00000", `${name}: the same with the keyboard`);
  const heights = await p.evaluate(() => [...document.querySelectorAll("summary")].map((x) => x.getBoundingClientRect().height));
  check(heights.every((h) => h >= 44), `${name}: every question is big enough for a finger`);
  await b.close();
}

async function keyboard(name, type) {
  const b = await type.launch(), p = await b.newPage(CALM), frame = () => p.evaluate(() => { const e = document.activeElement; return `${e.id} ${getComputedStyle(e).outlineStyle}`; });
  await open(p, { complain: complain(name) });
  await p.locator("#theme").focus(); await p.keyboard.press("Tab");
  const tabbed = await frame();
  await p.evaluate(() => document.activeElement.blur()); await p.locator("#text").click();
  check(tabbed === "text solid" && (await frame()) === "text none", `${name}: the big box shows a frame when you get there with the keyboard, and none after a click`);
  // Buttons without words say what they are when you point at them, and to a screen reader.
  const lost = await p.evaluate(() => [...document.querySelectorAll("button, a")].filter((x) => { const words = x.textContent.trim().toLowerCase(), name = (x.ariaLabel ?? words).toLowerCase(); return !name || !(x.className === "look" ? words.endsWith(name) : name.startsWith(words)) || (!words && x.title !== x.ariaLabel); }).map((x) => x.outerHTML.slice(0, 80)));
  check(!lost.length, `${name}: every button answers to the words on it${lost.length ? `, except ${lost.join(", ")}` : ""}`);
  const cuss = p.getByRole("switch", { name: "Cuss words", exact: true }), looks = p.getByRole("button", { name: "Change how cuss words look", exact: true }), bar = p.locator(".look[title='Solid bar']").first();
  await p.keyboard.press("Tab"); // from the mouse back to the keyboard
  await looks.focus(); await p.keyboard.press("Enter"); await bar.waitFor();
  const opened = await looks.getAttribute("aria-expanded");
  await bar.focus(); await p.keyboard.press("Enter"); await p.keyboard.press("Escape"); await bar.waitFor({ state: "hidden" });
  await p.waitForFunction(() => document.querySelector(".now").ariaExpanded === "false");
  check(opened === "true" && (await bar.evaluate((x) => x.ariaPressed)) === "true" && (await frame()).endsWith("solid"), `${name}: the looks open, change and close with the keyboard, and you are back where you were`);
  await cuss.focus(); await p.keyboard.press("Space");
  check(!(await cuss.isChecked()) && (await p.locator("[role=switch]:visible").count()) === 10, `${name}: ten switches with a name, which work with the keyboard`);
  await b.close();
}

/** Every switch stands next to the line it changes, and changes that line and no other. */
async function rows(name, type) {
  const b = await type.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 }, bypassCSP: true, ...CALM });
  await open(p, { complain: complain(name) });
  const { at, high, ids } = await p.evaluate(() => { const t = document.querySelector("#text").getBoundingClientRect(); return { at: t, high: t.height / 10, ids: [...document.querySelectorAll(".part > input")].map((x) => x.id.slice(3)) }; });
  const line = (i) => p.screenshot({ clip: { x: at.x - 8, y: at.y + i * high, width: at.width + 16, height: high } }).then((x) => x.toString("base64")), lines = async () => { const all = []; for (let i = 0; i < 10; i++) all.push(await line(i)); return all; };
  const changes = (was) => p.waitForFunction((was) => document.querySelector("#text").style.fontFamily !== was, was), flip = async (id) => { const was = await worn(p); await p.locator(`#on-${id}`).click(); await p.mouse.move(1, 1); await changes(was); };
  await openOwn(p); await p.locator(".opts textarea").fill("bitcoin"); await p.keyboard.press("Escape"); await p.mouse.click(2, 2); await later(p);
  const on = await lines(), wrong = [];
  check(new Set(on).size === 10, `${name}: ten different lines`);
  for (const [i, id] of ids.entries()) {
    await flip(id); const now = await lines(); await flip(id); const back = await lines(), moved = now.flatMap((x, n) => (x === on[n] ? [] : [n]));
    // Code colors are for a whole text, so they may color other lines too.
    if (!(id === "code" ? moved.includes(i) : moved.join() === String(i)) || back.some((x, n) => x !== on[n])) wrong.push(`${id} changes lines ${moved.map((n) => n + 1)}`);
  }
  check(ids.length === 10 && !wrong.length, `${name}: flip any of the ${ids.length} switches and the line next to it changes, no other does, and it changes back${wrong.length ? `, except: ${wrong.join("; ")}` : ""}`);
  // Every look is a different picture, and so is the text when you pick it.
  await p.locator(".part:has(#on-cuss) .now").click();
  const looks = p.locator(".part:has(#on-cuss) .look"), seen = new Set(), options = new Set();
  await p.waitForFunction(() => [...document.querySelectorAll(".opts:popover-open .look > :first-child")].every((x) => x.style.fontFamily.includes("SupercaseSample")));
  for (let i = 0; i < 3; i++) { const was = await worn(p); options.add((await looks.nth(i).locator("> :first-child").screenshot()).toString("base64")); await looks.nth(i).click(); await changes(was); seen.add(await line(0)); }
  check((await looks.count()) === 3 && options.size === 3 && seen.size === 3, `${name}: each look of a part shows itself, and the text gets the one you pick`);
  // A solid bar is one piece, without fine lines where one letter ends and the next begins.
  await looks.nth(1).click(); await p.keyboard.press("Escape"); await p.locator("#text").fill("motherfuckers"); await p.mouse.move(1, 1); await later(p);
  const uneven = await p.evaluate(async (png) => {
    const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode();
    const c = new OffscreenCanvas(i.width, i.height), x = c.getContext("2d"); x.drawImage(i, 0, 0);
    const row = [...Array(i.width).keys()].map((n) => x.getImageData(n, Math.round(i.height / 2), 1, 1).data[0]), full = row.map((v, n) => (v < 8 ? n : -1)).filter((n) => n >= 0);
    return { wide: full.at(-1) - full[0], light: Math.max(...row.slice(full[0], full.at(-1) + 1)) };
  }, await line(0));
  check(uneven.wide > 150 && uneven.light < 8, `${name}: a solid bar has no seams between its letters: ${uneven.wide} pixels wide, and the lightest one is ${uneven.light}`);
  // The switch wears the color that the text gets.
  await p.locator(".part:has(#on-slop) .now").click(); await p.locator(".part:has(#on-slop)").getByRole("button", { name: "Pink" }).click(); await later(p);
  check((await p.locator("#on-slop").evaluate((x) => getComputedStyle(x).backgroundColor)) === "rgb(240, 48, 156)" && (await p.evaluate(() => location.hash)).includes("slop..f0309c"), `${name}: pick a color, and the switch and the link have it`);
  await b.close();
}

/** The sizes people have, from a small phone to a big screen. The switches line up with the text, nothing wraps or sticks out, and nothing has a border. */
async function sizes(name, type) {
  const b = await type.launch(), p = await b.newPage(CALM), wrong = [];
  await open(p, { hash: "#font=mono&mix=cuss,private,slop,typos,danger,secrets,spam,numbers,code", complain: complain(name) });
  for (const kind of ["mono", "sans"]) {
    if (kind === "sans") { const was = await worn(p); await p.click("[data-kind=sans]"); await p.waitForFunction((was) => document.querySelector("#text").style.fontFamily !== was, was); }
    for (const [width, height] of [[360, 640], [390, 844], [820, 1180], [901, 700], [1134, 787], [1280, 720], [1440, 900], [2560, 1300]]) {
      await p.setViewportSize({ width, height });
      wrong.push(...(await p.evaluate(async ([kind, width]) => {
        const out = [], text = document.querySelector("#text"), t = text.getBoundingClientRect(), high = t.height / 10, say = (x) => out.push(`${kind} ${width}: ${x}`);
        if (text.scrollHeight > text.clientHeight + 1) say("a line of the example wraps");
        if (document.documentElement.scrollWidth > innerWidth) say("the page is wider than the window");
        if (width > 900) document.querySelectorAll("[id^=on-]").forEach((x, i) => { const r = x.getBoundingClientRect(); if (Math.abs(r.y + r.height / 2 - (t.y + (i + 0.5) * high)) > 1 || r.x < t.right) say(`${x.id} is not next to line ${i + 1}`); });
        const box = (q) => document.querySelector(q).getBoundingClientRect();
        if (width > 900 && box(".pills").bottom > innerHeight) say("the download buttons are out of view");
        const code = document.querySelector(".pills a"), main = box(".pills .main");
        if (code?.href !== "https://github.com/Nickanbe/supercase" || box(".pills a").height !== main.height || (width > 900 && box(".pills a").y !== main.y)) say("the way to the code is not a button like the others");
        if (width > 900 && Math.max(t.top - box("header").bottom, box(".under").top - t.bottom) > high) say("there is a hole above or below the example");
        for (const x of document.querySelectorAll("summary")) if (x.getBoundingClientRect().height > 50 || x.scrollWidth > x.clientWidth) say(`“${x.textContent}” wraps`);
        for (const x of document.querySelectorAll("body, body *")) { const s = getComputedStyle(x); if (["Top", "Right", "Bottom", "Left"].some((e) => parseFloat(s[`border${e}Width`]) > 0 && s[`border${e}Style`] !== "none")) say(`<${x.localName}> has a border`); }
        for (const box of document.querySelectorAll(".opts")) {
          box.parentElement.scrollIntoView({ block: "center" }); box.showPopover(); await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const r = box.getBoundingClientRect(); if (r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight || r.width < 200) say(`the looks of ${box.parentElement.firstChild.id} stick out`);
          box.hidePopover();
        }
        scrollTo(0, 0);
        return out;
      }, [kind, width])));
    }
  }
  check(!wrong.length, `${name}: in eight window sizes and both letters everything lines up, nothing sticks out, and nothing has a border${wrong.map((x) => `\n         ${x}`).join("")}`);
  await b.close();
}

/** Light and dark, and the first second, in which the parts switch on one after another. */
async function theme(name, type) {
  const b = await type.launch(), c = await b.newContext({ colorScheme: "dark" }), p = await c.newPage(), now = () => p.evaluate(() => `${document.documentElement.dataset.theme} ${getComputedStyle(document.documentElement).backgroundColor} ${document.querySelector("meta[name=theme-color]").content} ${document.querySelector("#theme").title}`);
  await p.addInitScript(() => { // what is there before the page's own script runs
    const seen = new MutationObserver(() => { if (document.body) { window.first = document.documentElement.dataset.theme; seen.disconnect(); } }); seen.observe(document, { childList: true, subtree: true });
    window.steps = []; addEventListener("DOMContentLoaded", () => new MutationObserver(() => window.steps.push(document.querySelectorAll(".waiting").length)).observe(document.querySelector("#parts"), { subtree: true, attributes: true, attributeFilter: ["class"] }));
  });
  await open(p, { complain: complain(name) });
  await p.waitForFunction(() => document.querySelector("main.ready") && !document.querySelector(".waiting"));
  const { steps, on, features } = await p.evaluate(() => ({ steps: window.steps.join(" "), on: document.querySelectorAll(".part > :checked").length, features: getComputedStyle(document.querySelector("#text")).fontFeatureSettings }));
  check(steps.endsWith("7 6 5 4 3 2 1 0") && on === 8 && features === "normal", `${name}: when the page opens, eight parts switch on one after another: ${steps}`);
  await p.reload(); await p.waitForSelector(".waiting", { state: "attached" }); await p.keyboard.press("Shift");
  check((await p.locator(".waiting").count()) === 0, `${name}: any key skips that`);
  const dark = await now(); await p.emulateMedia({ colorScheme: "light" }); await p.waitForFunction(() => document.documentElement.dataset.theme === "light");
  const along = await now(); await p.emulateMedia({ colorScheme: "dark" }); await p.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await p.click("#theme"); await p.waitForFunction(() => document.documentElement.dataset.theme === "light");
  const light = await now(); await p.emulateMedia({ colorScheme: "light" }); await p.emulateMedia({ colorScheme: "dark" }); await p.reload(); await p.waitForFunction(() => document.querySelector("#theme").title);
  check(dark === "dark rgb(0, 0, 0) #000000 Switch to light mode" && along === "light rgb(246, 246, 246) #f6f6f6 Switch to dark mode" && light === along && (await now()) === light && (await p.evaluate(() => window.first)) === "light", `${name}: light or dark goes along with your computer until you pick one, black is black, and your pick is there next time before anything is drawn`);
  await b.close();
}

const ID = "ejedpnhoennemmacbohgmbakfcgenaga"; // the extension's

/** Unzips a download, and says where its folder is. */
function unpack(zip, folder) { execFileSync("unzip", ["-q", zip, "-d", `${OUT}/${folder}`]); return `${process.cwd()}/${OUT}/${folder}/${zip.split("/").pop().replace(".zip", "")}`; }

/** The rest of what the menu keeps, when all you did was flip switches. */
const USUAL = { look: {}, color: {}, mono: false };
/** How many dots in a picture are red, and how many blue. Only in a stretch of one color, because on Linux black letters have thin colored edges. Any page can count them. */
const dots = (p, png) => p.evaluate(async (png) => {
  const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), x = new OffscreenCanvas(i.width, i.height).getContext("2d"), n = { red: 0, blue: 0 };
  x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, i.width, i.height).data, alike = (a, b) => [0, 1, 2].every((j) => Math.abs(d[a + j] - d[b + j]) < 10);
  for (let k = 4; k < d.length - 4; k += 4) { const [r, g, b] = d.slice(k, k + 3); if (!alike(k, k - 4) || !alike(k, k + 4)) continue; if (r > b + 50 && r > g + 50) n.red++; else if (b > r + 50) n.blue++; }
  return n;
}, png.toString("base64"));

/** Any website can put the extension's font in a frame without an address, and look which color it gets there. */
async function peek(p, font) {
  await p.evaluate(async (font) => { const f = Object.assign(document.createElement("iframe"), { id: "spy", srcdoc: `<style>@font-face { font-family: "Supercase Everywhere"; src: url(${font}) } p { font: 40px "Supercase Everywhere"; font-palette: --supercase-colors }</style><p>delve delve</p>`, style: "position:fixed;inset:0;width:300px;height:120px;background:#fff" }); document.body.append(f); await new Promise((done) => { f.onload = done; }); await f.contentDocument.fonts.load('40px "Supercase Everywhere"', "delve"); }, font);
  await new Promise((done) => setTimeout(done, 500)); return dots(p, await p.locator("#spy").screenshot());
}

/** An extension the way the page makes it when you change nothing. `hash` is what it says after the # in the address bar. */
const made = {};
const madeWith = (hash = "") => (made[hash] ??= (async () => {
  const b = await chromium.launch(), page = await b.newPage({ acceptDownloads: true, ...CALM }), folder = `made-${Object.keys(made).length}`;
  await open(page, { hash, complain: complain("making an extension") });
  const dir = unpack(await download(page, "extension", folder), folder);
  await b.close();
  return { dir, key: /KEY = "(\w+)"/.exec(readFileSync(`${dir}/parts.js`, "utf8"))[1] };
})());

/** A browser with a profile that can be opened again. `add` is "Load unpacked", with whatever pages are open at that moment. Playwright switches off the memory that makes the Back button fast. */
async function person(profile = mkdtempSync(`${process.cwd()}/${OUT}/profile-`)) {
  const c = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, ignoreDefaultArgs: ["--disable-extensions", "--disable-back-forward-cache"], args: ["--enable-unsafe-extension-debugging", "--disable-partial-raster", "--screen-info={1440x900}", DEBUG], viewport: { width: 900, height: 620 }, ...CALM }), browser = await c.browser().newBrowserCDPSession();
  return {
    c, profile, browser,
    async add(dir) { const [w] = await Promise.all([c.waitForEvent("serviceworker"), browser.send("Extensions.loadUnpacked", { path: dir })]); w.on("console", (m) => { if (m.type() === "error") check(false, `the extension's worker: ${m.text()}`); }); return w; },
  };
}

// Chrome lays out a drop-down list half a pixel higher the second time, with or without the extension. At the top of its line it stays put.
const BODY = `<!doctype html><meta charset="utf-8"><title>A page</title><style>* { font-synthesis: none } body { font: 16px/1.5 Georgia } select { width: 100px; vertical-align: top } md-icon { font-family: Icons }</style><md-icon>home</md-icon><p><span id="a">1234567</span></p><p id="p">holy shit, teh report from nick@example.com if you let it</p><textarea id="t"></textarea><select id="s"><option>1234567</select><input id="w" type="password"><input id="m" type="email"><div contenteditable><p><b id="e">1234567</b></p></div><pre><code><span id="c">1234567</span> <span id="d">abcdefg</span> teh <span id="k">if (x) return "yes"</span></code></pre><input id="n" autocomplete="one-time-code"><i class="material-icons" id="i" style="font-family:monospace">home</i><kbd><span id="kbd">1234567</span></kbd><p class="mono"><b id="mono">1234567</b></p><p class="font-monospace"><b id="github">1234567</b></p><p style="font-variant: small-caps"><span id="caps">password: hunter2222</span></p><span id="empty" class="ti ti-home" style="font-family:monospace"></span><div class="ace_editor"><div class="ace_line"><span id="ace">1234567</span></div></div><div class="xterm"><div class="xterm-rows"><span id="term">1234567</span></div></div><p class="monospaced"><b id="spaced">1234567</b></p><p class="mono-text"><b id="letters">1234567</b></p><p class="font-mono-small"><b id="small">1234567</b></p>${["my-box", "div"].map((tag) => `<${tag} class="host"><template shadowrootmode="open"><style>input { font: inherit }</style><input><div contenteditable>1234567</div></template></${tag}>`).join("")}`;
/** Some website. Paths that start with /strict have a policy that allows nothing, and /frame shows whatever address comes after it. */
async function website() {
  const asked = [], server = createServer((q, r) => {
    asked.push(q.url);
    r.setHeader("content-type", "text/html");
    if (q.url.startsWith("/strict")) r.setHeader("content-security-policy", "default-src 'none'; font-src 'self'; style-src 'unsafe-inline'");
    const [path, inside] = q.url.split("?");
    r.end(`${path === "/frame" ? "<!doctype html>" : BODY}${inside ? `<iframe src="${decodeURIComponent(inside).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}"></iframe>` : ""}`);
  });
  await new Promise((done) => server.listen(0, done));
  const { port } = server.address();
  return { one: `http://127.0.0.1:${port}/`, two: `http://localhost:${port}/`, at: (name) => `http://${name}.localhost:${port}/`, asked, close: () => server.close() };
}
/** Waits until it wears the font. With Mono for all text, one of them is enough for a page. */
const wears = (p, fonts = 2) => p.waitForFunction((n) => /Supercase Everywhere/.test(getComputedStyle(document.querySelector("#p")).fontFamily) && new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family)).size >= n, fonts, { timeout: 20_000 });

async function extension(share) {
  const what = share ? "extension with own words" : "extension", b = await chromium.launch(), page = await b.newPage({ acceptDownloads: true, ...CALM }), folder = share ? "with-own" : "without-own";
  await open(page, { complain: complain(what) });
  await openOwn(page); await page.locator(".opts textarea").fill("bitcoin");
  if (share) await page.locator(".opts label").click();
  await page.waitForFunction((end) => document.querySelector("#going").textContent.endsWith(end), share ? "every download." : "only.");
  const zip = await download(page, "extension", folder);
  const shown = await inView(page, "#with-extension[open]"), steps = await page.locator("#with-extension[open] li").allTextContents(), line = page.locator("#said");
  check(share ? (await line.textContent()) === "One word of your own is in this file, and anyone who gets it can read it." && (await line.boundingBox()).width > 200 : (await line.boundingBox()).width < 2, `${what}: a line under the buttons ${share ? "says that your word is in the file" : "would only say what you can see, so it is for screen readers"}`);
  check(steps.length === 4 && steps[1].includes("chrome://extensions") && steps[2].includes("pick the whole folder") && steps[3].includes("icon in the toolbar") && shown, `${what}: the page then lists ${steps.length} steps to install it, all in view`);
  if (!share) await page.screenshot({ path: `${OUT}/install-steps.png` });
  await b.close();

  const dir = unpack(zip, folder), files = readdirSync(dir), read = readFileSync(`${dir}/HOW-TO-INSTALL.txt`, "utf8");
  const fonts = readdirSync(`${dir}/fonts`), usual = share ? undefined : await madeWith();
  check(fonts.filter((f) => /^(sans|mono|code)-[0-9a-f]{8}\.ttf$/.test(f)).length === 3 && readFileSync(`${dir}/NOTICES.txt`, "utf8").includes("Elia Kuratli"), `${what}: ${files.length} things in one folder, with the fonts and the notices`);
  check(share || fonts.every((f) => readFileSync(`${dir}/fonts/${f}`).equals(readFileSync(`${usual.dir}/fonts/${f}`))), `${what}: websites can load the fonts, and they are the same as anyone else's`);
  check(read.includes("pick this whole folder") && read.includes("switch it off on websites where every character counts") && read.includes("Any website you open can tell") && read.includes(share ? "words are in here too" : "words are not in here"), `${what}: its guide says how to install it, where to switch it off and what websites can tell`);

  const { c, add } = await person(), web = await website();
  const id = new URL((await add(dir)).url()).host;
  check(id === ID, `${what}: its ID is the same for everyone`);
  for (const path of share ? ["plain"] : ["plain", "strict"]) {
    const p = await c.newPage(), on = `${what} on a ${path} site`;
    await p.goto(web.two + path);
    await wears(p).catch(() => {}); // the check below says so
    const seen = await p.evaluate(() => {
      const css = (q) => getComputedStyle(document.querySelector(q)), wide = (q) => document.querySelector(q).getBoundingClientRect().width, on = (q) => css(q).fontFeatureSettings;
      // What any website can do: draw a word in the extension's font and look for colour.
      const finds = (word) => {
        const x = document.createElement("canvas").getContext("2d");
        x.canvas.width = 400; x.font = '30px "Supercase Everywhere"'; x.fillText(word, 5, 60);
        const d = x.getImageData(0, 0, 400, 150).data;
        return d.some((_, i) => i % 4 === 0 && Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]) > 30);
      };
      return {
        text: css("p").fontFamily, box: css("#t").fontFamily, code: css("#c").fontFamily, icon: css("#i").fontFamily + css("md-icon").fontFamily + css("#empty").fontFamily, bold: css("#e").fontSynthesisWeight + css("#c").fontSynthesisWeight, exact: [...["#c", "#n", "#t", "#s", "#w", "#m", "#e", "#kbd", "#mono", "#github", "#ace", "#term", "#spaced", "#letters", "#small"].map(on), ...[...document.querySelectorAll(".host")].flatMap((x) => [...x.shadowRoot.querySelectorAll("input, div")].map((x) => getComputedStyle(x).fontFeatureSettings))], reading: on("#a"), commas: wide("#c") !== wide("#d"),
        faces: [...document.fonts].map((f) => `${f.family.replace(/"/g, "")} ${f.status}`).sort(), urls: performance.getEntriesByType("resource").map((e) => e.name).filter((u) => u.startsWith("chrome-extension")), slop: finds("delve"), own: finds("bitcoin"), other: finds("house"),
      };
    });
    check(/Everywhere"/.test(seen.text) && /Everywhere"/.test(seen.box) && /Everywhere Mono"/.test(seen.code) && !/Everywhere/.test(seen.icon), `${on}: text, text boxes and code change, icons don't`);
    // The browser leaves out a 1, because that is what a feature without a number means.
    check(seen.exact.length === 19 && seen.exact.every((x) => /"cv06"(,|$)/.test(x) && /"cv09"(,|$)/.test(x)) && !seen.commas && /"cv06" 0/.test(seen.reading) && /"cv09" 0/.test(seen.reading), `${on}: code and anything you type into show what was typed, in web components too, and reading still gets fixes`);
    check(seen.bold === "autoauto", `${on}: bold still shows, even where the site forbids the browser to make it`);
    // A page that opens right after the extension was added can have each of them twice, which does no harm.
    check(["Supercase Everywhere loaded", "Supercase Everywhere Mono loaded"].every((x) => seen.faces.includes(x)) && seen.faces.includes("Supercase Everywhere Code unloaded") && !seen.faces.includes("Supercase Everywhere Code loaded"), `${on}: both fonts load, and the slower one for code colours stays out of it: ${seen.faces.join(", ")}`);
    check(!seen.urls.length, `${on}: the page can't see where the font files are`);
    check(seen.slop && !seen.other && seen.own === share, `${on}: the page can tell that AI slop is on, and ${share ? "can" : "can't"} find “bitcoin” on your list`);
    const caps = async (t) => { await p.evaluate((t) => { document.querySelector("#caps").textContent = t; }, t); return p.locator("#caps").screenshot(); }, hidden = await caps("password: hunter2222"), shown = await caps("hello there");
    check((await caps("password: mankey7391")).equals(hidden) && !(await caps("hello where")).equals(shown), `${on}: a password in small capitals is hidden as well`);
    // Gmail cuts long words into pieces, and a key has to be hidden all the same. Two that are hidden look alike.
    await p.evaluate(() => document.body.append(Object.assign(document.createElement("div"), { className: "a3s", id: "mail" })));
    const mail = async (...pieces) => { await p.evaluate((pieces) => document.querySelector("#mail").replaceChildren(...pieces.flatMap((x, i) => (i ? [document.createElement("wbr"), x] : [x]))), pieces); return p.locator("#mail").screenshot(); }, alike = [];
    for (const [one, two] of [[["OpenAI key: sk-proj-", "FakeFake1234567890abcdFAKEfake"], ["OpenAI key: sk-proj-", "Zahn7Zahn0987654321dcbaZAHNzah"]], [["private key: 0x1f2e3d4c5b6a79880f1e2d3c4b5a", "69788796a5b4c3d2e1f00123456789"], ["private key: 0xa5b4c3d2e1f0f0e1d2c3b4a59687", "78695a4b3c2d1e0f98765432100123"]], [["christopher.montgomery@", "engineering.example.com"], ["alexandrina.fitzgerald@", "maintenance.example.org"]]]) alike.push((await mail(...one)).equals(await mail(...two)));
    await mail(...Array.from({ length: 12 }, () => "abcdefghijklmnopqrstuvwxyz0123"));
    const fits = await p.evaluate(() => ["a3s", "hP"].every((name) => [false, true].every((inside) => { const x = document.querySelector("#mail"); x.className = name; x.style.width = "300px"; if (inside) { const b = document.createElement("b"); b.append(...x.childNodes); x.append(b); } return x.scrollWidth <= 300 && x.getBoundingClientRect().height > 100; })));
    check(alike.length === 3 && alike.every(Boolean) && fits, `${on}: a long key or address that Gmail cuts into pieces is hidden as a whole, and a very long word still breaks where the line is full`);
    if (!share) await p.screenshot({ path: `${OUT}/extension-${path}.png`, clip: { x: 0, y: 0, width: 520, height: 260 } });
  }
  // A page that could show the switches in a frame could trick you into flipping them.
  if (!share) {
    const p = await c.newPage(); await p.goto(`${web.two}frame?${encodeURIComponent(`chrome-extension://${id}/popup.html`)}`); await p.waitForTimeout(300);
    const [, frame] = p.frames(), inside = await frame.evaluate(() => `${location.protocol} ${document.querySelectorAll("[role=switch]").length}`);
    check(inside === "chrome-error: 0", `${what}: no website can put the switches in a frame of its own`);
  }
  // The page that makes these fonts must keep showing the one you are making, and "Show what's really typed" must show just that.
  const elsewhere = (await serve()).home, places = [["its own page", site.home], ["a copy of its page somewhere else", elsewhere]];
  if (FOLDER !== "/") places.push(["its own page, opened without the last slash", site.home.slice(0, -1)]);
  if (!share) for (const [where, home] of places) {
    const p = await c.newPage(); await open(p, { home, complain: complain(`extension on ${where}`) });
    const live = await worn(p), faces = await p.evaluate(() => [...document.fonts].some((f) => f.family.includes("Everywhere"))), calm = await p.evaluate(() => [...document.querySelectorAll("#text, .what, p, button")].every((x) => { const s = getComputedStyle(x); return s.fontFeatureSettings === "normal" && !s.fontFamily.includes("Everywhere"); }));
    const press = async (off) => { await p.click("#peek"); await p.waitForFunction((off) => (getComputedStyle(document.querySelector("#text")).fontFeatureSettings === "normal") !== off, off); return p.evaluate(() => getComputedStyle(document.querySelector("#text")).fontFeatureSettings.match(/cv\d\d/g)?.sort().join() ?? ""); };
    const plain = await press(true), same = await worn(p), again = await press(false);
    check(faces === (home === elsewhere) && calm && /^"?SupercaseLive/.test(live) && plain === "cv01,cv02,cv03,cv04,cv05,cv06,cv07,cv08,cv09,cv10" && again === "" && same === live && (await worn(p)) === live, `${what} on ${where}: ${home === elsewhere ? "the text still wears the font being made" : "it stays away"}, the plain letters are plain, and so is everything around them`);
  }
  await c.close();
  web.close();
}

/** The switches behind the icon, used like a person does: with pages already open, on one website and not another, and after a restart. */
async function switches() {
  const b = await chromium.launch(), page = await b.newPage({ acceptDownloads: true, ...CALM });
  await open(page, { hash: "#font=sans&mix=cuss,private.bar,slop,typos,danger,secrets,spam,numbers", complain: complain("switches") });
  const dir = unpack(await download(page, "extension", "switches"), "switches"), web = await website();
  await b.close();

  let { c, add, profile } = await person();
  const visit = async (url) => { const p = await c.newPage(); await p.goto(url); return p; }, picture = (p) => p.screenshot();
  /** Are these the same dot for dot? If not, keep both to look at. */
  const same = (now, then, name) => { if (now.equals(then)) return true; writeFileSync(`${OUT}/${name}-now.png`, now); writeFileSync(`${OUT}/${name}-then.png`, then); return false; };
  const css = (p, q = "#p") => p.evaluate((q) => { const s = getComputedStyle(document.querySelector(q)); return `${s.fontFamily} ${s.fontFeatureSettings}`; }, q);
  const until = (p, what, q = "#p") => p.waitForFunction(([q, re]) => { const s = getComputedStyle(document.querySelector(q)); return new RegExp(re).test(`${s.fontFamily} ${s.fontFeatureSettings}`); }, [q, what], { timeout: 5000 }).then(() => true, () => false);
  const ON = '"cv03" 0', OFF = '"cv03",', LINED = '"cv14"', NONE = "^Georgia normal$";
  const one = await visit(web.one), two = await visit(web.two), own = await picture(one);
  let w = await add(dir);
  check((await until(one, ON)) && (await until(two, ON)), "switches: pages that are already open get the font, without a reload");
  await wears(one); await one.waitForTimeout(100);
  const all = await picture(one);

  const popup = async (p) => { await p.bringToFront(); const x = await openPopup(w, profile); return { ...x, async close() { check(!x.errors.length, `switches: the popup has nothing to complain about${x.errors.map((e) => `\n         ${e}`).join("")}`); await x.close(); } }; };
  const row = (n) => `#parts .row:nth-child(${n}) .part`, arrow = (n) => `#parts .row:nth-child(${n}) .now`; // cuss words are the first line, code colours the ninth
  let pop = await popup(one);
  const names = await pop.switches(), size = await pop.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  check(names.join(", ") === "This website: on, Cuss words: on, Private details: on, AI slop: on, Typos and grammar: on, Dangerous commands: on, Keys and passwords: on, Spam phrases: on, Big numbers: on, Code colors: off", `switches: the popup starts the way the page was: ${names.join(", ")}`);
  check(size[0] === size[2] && size[1] === size[3], `switches: everything fits in it, ${size[0]} by ${size[1]}`);
  writeFileSync(`${OUT}/popup.png`, await pop.picture());

  await pop.click(row(1));
  const both = (await until(one, OFF)) && (await until(two, OFF)); await one.waitForTimeout(100);
  const three = await visit(web.one);
  check(both && (await css(three)).includes(OFF) && !(await picture(one)).equals(all), "switches: a flip changes every open page right away, and pages you open later");
  await three.close(); await pop.close(); pop = await popup(one);
  await pop.click(row(1)); await until(one, ON); await until(two, ON); await one.waitForTimeout(100);
  check(same(await picture(one), all, "flipped-back"), "switches: flip it back and the page looks exactly like before");
  await pop.close(); pop = await popup(one);
  const way = []; for (let i = 0; i < 6; i++) { await pop.key("Tab"); way.push(await pop.evaluate(() => { const e = document.activeElement; return e.ariaLabel ?? e.labels?.[0]?.querySelector(".what").textContent ?? e.textContent; })); if (i === 3) await pop.key(" ", "Space"); }
  check((await until(one, OFF)) && (await pop.switches())[1] === "Cuss words: off" && way.join(", ") === "Sans, Mono, This website, Cuss words, Change how cuss words look, Private details", `switches: they work with the keyboard too, in this order: ${way.join(", ")}`);

  // Code colours have a font of their own, and only code gets it.
  const reading = await css(one);
  await pop.click(row(9));
  check((await until(one, "Everywhere Code", "#k")) && (await css(one)) === reading, "switches: code colours only go to code");
  await pop.click(row(9)); await until(one, "Everywhere Mono", "#k");
  await one.waitForTimeout(100); const flipped = await picture(one);

  await pop.click("#site");
  const away = await until(one, NONE); await one.waitForTimeout(100);
  check(away && same(await picture(one), own, "switched-off"), "switches: switch a website off and it looks exactly like it did without the extension, right away");
  const fresh = await visit(web.one);
  check((await css(fresh)) === "Georgia normal" && (await fresh.evaluate(() => document.fonts.size)) === 0 && (await css(two)).includes(OFF), "switches: it stays off there, without a trace, and other websites keep it");
  await fresh.close(); await pop.close(); pop = await popup(one);
  writeFileSync(`${OUT}/popup-away.png`, await pop.picture());
  await pop.click(row(1)); await until(two, ON); await pop.click(row(1)); await until(two, OFF);
  check((await css(one)) === "Georgia normal", "switches: flipping a part leaves that website alone");
  await pop.click("#site"); await until(one, OFF); await one.waitForTimeout(100);
  check(same(await picture(one), flipped, "switched-on"), "switches: switch the website back on and everything is back");

  // Behind the arrow at the end of a line are its looks and colors, and on top are the letters. It all shows right away on pages that are open, and later pages get it too.
  await pop.click(arrow(1));
  const offered = await pop.evaluate(() => [...document.querySelectorAll(":popover-open button")].map((b) => b.ariaLabel).join(", ")); await pop.click(".opts:popover-open .look:nth-child(3)");
  const lined = (await until(one, LINED)) && (await until(two, LINED)), again = (await pop.switches())[1]; await one.waitForTimeout(100); const red = await dots(one, await picture(one));
  await pop.click('.opts:popover-open [title="Blue"]'); await one.waitForTimeout(300); const blue = await dots(one, await picture(one));
  writeFileSync(`${OUT}/popup-looks.png`, await pop.picture());
  check(offered === "Blur, Solid bar, Underline, Red, Orange, Green, Blue, Purple, Pink" && lined && again === "Cuss words: on" && red.red > 20 && red.blue < 5 && blue.blue > 20 && blue.red < 5, `switches: the arrow offers ${offered}. Another look and another color show on every open page right away: ${JSON.stringify([red, blue])}`);
  await pop.evaluate(() => document.querySelector(":popover-open").hidePopover()); await pop.click("[data-kind=mono]");
  const mono = (await until(one, "^\"Supercase Everywhere Mono\"")) && (await until(two, "^\"Supercase Everywhere Mono\"")); await one.waitForTimeout(100);
  const picked = await picture(one), later = await visit(web.one); await wears(later, 1); await later.waitForTimeout(200);
  check(mono && same(await picture(later), picked, "opened-later") && (await dots(later, picked)).blue > 20, "switches: Mono puts all text in letters that are equally wide, and a page that opens later has the look, the color and the letters");
  const inside = await later.evaluate(async () => { const f = Object.assign(document.createElement("iframe"), { srcdoc: "<p>holy shit</p>", style: "position:fixed;inset:0;width:300px;height:80px;background:#fff" }); document.body.append(f); await new Promise((done) => { f.onload = done; }); await f.contentDocument.fonts.ready; return f.contentDocument.fonts.size; }); await later.waitForTimeout(300);
  const framed = await dots(later, await later.locator("iframe").screenshot());
  check(inside === 3 && framed.blue > 5 && !framed.red, `switches: a frame without an address has that color too: ${JSON.stringify(framed)}`);
  check(await later.evaluate(() => ![...document.styleSheets].length || ![...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => /supercase/i.test(r.cssText)); } catch { return true; } })), "switches: a page doesn't get to see those style sheets");
  await later.close(); await pop.close();

  const making = await c.newPage(); await open(making, { complain: complain("switches: its own page") }); pop = await popup(making);
  const home = await pop.evaluate(() => document.querySelector("#site").innerText), homeNames = await pop.switches();
  check(home === "This page shows the font you’re making." && homeNames.length === 9 && !(await making.evaluate(() => [...document.fonts].some((f) => f.family.includes("Everywhere")))), `switches: on the page that made it, it says so and has no switch for it: “${home}”`);
  await pop.close();
  const settings = await visit("chrome://version/"); pop = await popup(settings);
  const kept = await pop.evaluate(() => document.querySelector("#site").innerText);
  check(kept === "Extensions can’t change this page." && (await pop.switches()).length === 9, `switches: on a page that belongs to the browser: “${kept}”`);

  // Nothing leaves, even if someone found a way to run code in here.
  const seen = web.asked.length, ways = async (url) => {
    const out = {}, tries = { fetch: () => fetch(`${url}leak-fetch`, { mode: "no-cors" }), socket: () => new Promise((done, fail) => { const s = new WebSocket(`${url.replace("http", "ws")}leak-socket`); s.onopen = done; s.onerror = fail; }) };
    if (globalThis.document) Object.assign(tries, { image: () => new Promise((done, fail) => { const i = new Image(); i.onload = i.onerror = fail; i.src = `${url}leak-image`; }), script: () => new Promise((done, fail) => { const x = document.createElement("script"); x.onload = done; x.onerror = fail; x.src = `${url}leak-script`; document.head.append(x); }), frame: () => new Promise((done, fail) => { const x = document.createElement("iframe"); x.src = `${url}leak-frame`; document.body.append(x); setTimeout(fail, 500); }), eval: () => new Promise((done, fail) => { try { done(new Function("return 1")()); } catch (e) { fail(e); } }) });
    for (const [k, go] of Object.entries(tries)) try { await Promise.race([go(), new Promise((_, no) => setTimeout(no, 1500))]); out[k] = "got out"; } catch { out[k] = "blocked"; }
    return out;
  };
  const tried = { ...(await pop.evaluate(ways, web.one)), ...Object.fromEntries(Object.entries(await w.evaluate(ways, web.one)).map(([k, v]) => [`worker ${k}`, v])) }, leaked = web.asked.slice(seen).filter((x) => x.includes("leak"));
  check(Object.keys(tried).length === 8 && Object.values(tried).every((x) => x === "blocked") && !leaked.length, `switches: its code has no way out: ${Object.entries(tried).map((x) => x.join(" ")).join(", ")}${leaked.length ? `, but the server got ${leaked}` : ""}`);
  await pop.evaluate(() => window.close()).catch(() => {});

  // Close the browser and open it again. It forgets an extension that a test added, but not what that saved. For one that you added, it reads the rules from here.
  pop = await popup(one); await pop.click("#site"); await until(one, NONE); await pop.close(); await two.bringToFront(); await two.waitForTimeout(100); const last = await picture(two); await c.close();
  const folder = `${profile}/Default/Extension Scripts`, rules = readdirSync(folder).filter((f) => f.endsWith(".log")).map((f) => readFileSync(`${folder}/${f}`, "latin1")).join("").split("dynamic_scripts").pop();
  check(["look/cuss.line.css", "look/mono.css", "*://127.0.0.1/*"].every((x) => rules.includes(x)), "switches: when it closes, the browser keeps the rules the way you left them");
  ({ c, add } = await person(profile)); w = await add(dir);
  const other = await visit(web.two), still = await until(other, LINED); await wears(other, 1); await other.waitForTimeout(200);
  check(still && same(await picture(other), last, "after-a-restart") && (await css(await visit(web.one))) === "Georgia normal", "switches: and after a restart the pages look the same, with your color as well");

  // It can also close right after a flip, before that reached its rules. The next start has to put that right. The browser clears away what a
  // test added before it starts again, so here the worker hears that it just did.
  const rule = (change) => w.evaluate(async (change) => { if (change) await chrome.scripting.updateContentScripts([{ id: "supercase", persistAcrossSessions: true, ...change }]); return (await chrome.scripting.getRegisteredContentScripts())[0]; }, change);
  const start = () => w.evaluate(() => chrome.runtime.onStartup.dispatch()), had = await rule();
  await rule({ css: ["font.css"], excludeMatches: ["*://nothing.example/*"] });
  const late = await visit(web.two), astray = await visit(web.one), behind = (await until(late, ON)) && (await until(astray, ON));
  await start();
  const mended = (await until(late, LINED)) && (await until(astray, NONE)), has = await rule();
  check(behind && mended && [has.css, has.excludeMatches].join() === [had.css, had.excludeMatches].join(), "switches: if it closed before a flip got through, the next start puts the rules and the open pages right");
  await rule({ runAt: "document_idle" }); await start(); await late.waitForTimeout(400);
  check((await rule()).runAt === "document_idle", "switches: any other start leaves the rules alone");
  await c.close(); web.close();
}

/** What a page or a frame shows: this website is switched off, or the password in it is hidden or not. */
const shows = (frame) => frame.evaluate(() => { const s = getComputedStyle(document.querySelector("#p")); return !/Everywhere/.test(s.fontFamily) ? "away" : /"cv01" 0/.test(s.fontFeatureSettings) ? "hidden" : "readable"; });
/** Waits until it does. Pages find out a moment after you flip a switch. */
async function settles(frame, want) { for (let i = 0; i < 60; i++) { if ((await shows(frame)) === want) return want; await new Promise((done) => setTimeout(done, 50)); } return shows(frame); }

/** Every page goes by its own website: a frame, a window that a page fills itself, and one that the Back button brings back. */
async function frames() {
  const { dir, key } = await madeWith(), { c, add, profile } = await person(), w = await add(dir), web = await website(), shop = web.at("shop"), bank = web.at("bank"), wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const set = (off, ...sites) => w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, off: ["code", ...(off ? ["secrets"] : [])], sites }), READABLE = true, HIDDEN = false;
  const wrong = [], see = async (when, ...pairs) => { for (const [name, frame, want] of pairs) { const got = await settles(frame, want); if (got !== want) wrong.push(`${when}: the ${name} is ${got}, not ${want}`); } };
  const said = (what) => { check(!wrong.length, `frames: ${what}${wrong.map((x) => `\n         ${x}`).join("")}`); wrong.length = 0; };

  const p = await c.newPage(), inner = () => p.frames().find((f) => f.url().startsWith(bank));
  await set(HIDDEN, "bank.localhost"); await wait(300); await p.goto(`${shop}page?${encodeURIComponent(`${bank}inside`)}`); await see("open the shop", ["shop", p, "hidden"], ["bank's frame", inner(), "away"]);
  await set(HIDDEN, "bank.localhost", "shop.localhost"); await see("switch the shop off", ["shop", p, "away"], ["bank's frame", inner(), "away"]);
  await set(HIDDEN, "bank.localhost"); await see("and on again", ["shop", p, "hidden"]); await wait(200); await see("and on again", ["bank's frame", inner(), "away"]);
  await set(READABLE, "shop.localhost"); await see("the other way round, without passwords", ["shop", p, "away"], ["bank's frame", inner(), "readable"]);
  await set(HIDDEN, "shop.localhost"); await see("switch passwords on", ["bank's frame", inner(), "hidden"], ["shop", p, "away"]);
  said("a frame goes by the switch of its own website, whatever happens to the page around it");

  await set(HIDDEN); await p.goto(`${shop}opener`); await settles(p, "hidden");
  const body = `<!doctype html><meta charset=utf-8><p id=p>password: hunter2222</p>`, all = { shop: p };
  for (const [name, go] of Object.entries({ "window it fills": (body) => { const o = window.open(""); o.document.write(body); o.document.close(); }, "window with a blob in it": (body) => { window.open(URL.createObjectURL(new Blob([body], { type: "text/html" }))); } })) [all[name]] = await Promise.all([c.waitForEvent("page"), p.evaluate(go, body)]);
  await p.evaluate((body) => { for (const more of [{ srcdoc: body }, { src: URL.createObjectURL(new Blob([body], { type: "text/html" })) }]) document.body.append(Object.assign(document.createElement("iframe"), more)); }, body);
  await p.waitForFunction(() => [...document.querySelectorAll("iframe")].every((f) => f.contentDocument?.querySelector("#p")));
  p.frames().slice(1).forEach((f, i) => { all[`frame ${i + 1}`] = f; });
  const every = (want, inside = false) => Object.entries(all).filter(([name]) => !inside || !name.startsWith("window")).map(([name, frame]) => [name, frame, want]);
  await see("at first", ...every("hidden")); await set(READABLE); await see("switch passwords off", ...every("readable")); await set(HIDDEN); await see("and on again", ...every("hidden"));
  await set(HIDDEN, "shop.localhost"); await see("switch the shop off", ...every("away", true)); await set(HIDDEN); await see("and on again", ...every("hidden"));
  said("two windows and two frames without an address follow every part, and the frames also follow the switch of the page around them");

  // The browser's list of frames has no "blob:" in it, but it does have the frame inside one.
  const q = await c.newPage(); await set(READABLE, "bank.localhost"); await wait(300); await q.goto(`${shop}page?${encodeURIComponent(`${bank}inside`)}`);
  await q.evaluate((body) => { document.body.append(Object.assign(document.createElement("iframe"), { src: URL.createObjectURL(new Blob([`${body}<iframe srcdoc="<p id=p>password: hunter2222</p>"></iframe>`], { type: "text/html" })) })); }, body);
  const deep = () => q.frames().find((f) => f.parentFrame()?.url().startsWith("blob:")); for (let i = 0; i < 60 && !(await deep()?.evaluate(() => !!document.querySelector("#p")).catch(() => false)); i++) await wait(50);
  const parts = (want) => [["page", q, want], ["frame inside a frame", deep(), want], ["bank's frame", q.frames().find((f) => f.url().startsWith(bank)), "away"]];
  await see("open it", ...parts("readable")); await set(HIDDEN, "bank.localhost"); await see("switch passwords on", ...parts("hidden")); await set(HIDDEN, "bank.localhost", "shop.localhost"); await see("switch the shop off", ...parts("away")); await q.close();
  said("a frame inside one that the browser doesn't list goes by the page around both");

  // And a window that isn't in it either, with a website in a frame.
  await set(HIDDEN); await p.bringToFront(); const [odd] = await Promise.all([c.waitForEvent("page"), p.evaluate((body) => { window.open(URL.createObjectURL(new Blob([body], { type: "text/html" }))); }, `${body}<iframe src="${bank}inside"></iframe>`)]);
  const within = () => odd.frames().find((f) => f.url().startsWith(bank)); for (let i = 0; i < 60 && !(await within()?.evaluate(() => !!document.querySelector("#p")).catch(() => false)); i++) await wait(50);
  const them = (page, frame) => [["window", odd, page], ["bank's frame", within(), frame]];
  await see("open it", ...them("hidden", "hidden")); await set(HIDDEN, "bank.localhost"); await see("switch the bank off", ...them("hidden", "away")); await set(READABLE, "bank.localhost"); await see("switch passwords off", ...them("readable", "away")); await wait(100);
  if (await within().evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--supercase-secrets"))) wrong.push("bank's frame can read that passwords are off, and the bank is switched off");
  await set(HIDDEN); await see("and all of it on again", ...them("hidden", "hidden")); await odd.close();
  said("a website in a window without an address goes by its own switch");

  const font = `chrome-extension://${ID}/fonts/${readdirSync(`${dir}/fonts`).find((f) => f.startsWith("sans"))}`, spy = async (...sites) => {
    await w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, color: { slop: "#2b87ff" }, off: ["code"], sites }); await wait(300);
    const s = await c.newPage(); await s.goto(`${shop}page`); const n = await peek(s, font); await s.close(); return n;
  };
  const on = await spy(), off = await spy("shop.localhost");
  check(on.blue > 5 && !on.red && off.red > 5 && !off.blue, `frames: a website that is switched off can't find out your colors in a frame without an address: ${JSON.stringify([on, off])}`);

  await set(HIDDEN); await wait(300); await all["window it fills"].bringToFront(); const popup = await openPopup(w, profile), text = await popup.evaluate(() => document.querySelector("#site").innerText); await popup.close();
  check(text === "This page has no address, so it has no switch of its own.", `frames: the popup on such a window: “${text}”`);

  // Leave a page, flip something, and go back to it. The browser brings it back from its memory, the way it was.
  const back = async (q) => { await q.evaluate(() => { setTimeout(() => history.back(), 0); }); await q.waitForFunction(() => location.pathname === "/left"); return q.evaluate(() => window.kept); };
  const left = async (first) => { const q = await c.newPage(); await first(); await wait(300); await q.goto(`${shop}left`); await q.evaluate(() => { window.kept = "from memory"; }); await wait(200); await q.goto(`${bank}next`); await wait(300); return q; };
  const again = [];
  for (const [name, before, after, want] of [["passwords were readable, and you switched them on", () => set(READABLE), () => set(HIDDEN), "hidden"], ["you switched the website off", () => set(HIDDEN), () => set(HIDDEN, "shop.localhost"), "away"], ["you switched it back on", () => set(HIDDEN, "shop.localhost"), () => set(HIDDEN), "hidden"]]) {
    const q = await left(before); await after(); await wait(400); again.push(await back(q)); await see(name, ["page you go back to", q, want]);
    // and it keeps up from there
    await set(READABLE); await see(`${name}, and then switched passwords off`, ["page you went back to", q, "readable"]); await q.close();
  }
  said("the Back button brings back a page with today's switches, not the ones it had when you left"); check(again.every((x) => x === "from memory"), "frames: and those pages did come from the browser's memory");
  await c.close(); web.close();
}

/** A page that the browser loads before you click its link. It doesn't do that while a debugger watches, so this one starts by hand, and the pages tell the server what they show. */
async function ahead() {
  const { dir, key } = await madeWith(), profile = mkdtempSync(`${process.cwd()}/${OUT}/profile-`), told = [], wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let click; const until = async (find) => { for (let i = 0; i < 400; i++) { const found = await find(); if (found) return found; await wait(50); } throw new Error(`ahead: nothing came of ${find}`); };
  const next = `<!doctype html><p id="p">password: hunter2222</p><script>const tell = (when) => fetch("/told?" + when + " " + (${shows})({ evaluate: (f) => f() }));
    if (document.prerendering) { document.addEventListener("prerenderingchange", () => tell("at the click")); tell("ahead"); } else tell("late");</script>`;
  const ready = `<!doctype html><p id="p">password: hunter2222</p><script>const it = (${shows})({ evaluate: (f) => f() }); fetch("/told?" + it); if (it !== "hidden") setTimeout(() => location.reload(), 100);</script>`;
  const list = `<!doctype html><script type="speculationrules">{"prerender":[{"urls":["/next"],"eagerness":"immediate"}]}</script><script>fetch("/click").then(() => { location.href = "/next"; });</script>`;
  const server = createServer((q, r) => {
    const [path, what] = decodeURIComponent(q.url).split("?"); if (path === "/click") { click = () => r.end(); return; }
    if (path === "/told") told.push(what);
    r.setHeader("content-type", "text/html"); r.end({ "/ready": ready, "/list": list, "/next": next }[path]);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const b = spawn(chromium.executablePath(), ["--headless=new", "--no-sandbox", `--user-data-dir=${profile}`, DEBUG, `--disable-extensions-except=${dir}`, `--load-extension=${dir}`, "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--use-mock-keychain", "--password-store=basic", "about:blank"], { stdio: "ignore" });
  process.on("exit", () => b.kill()); // or it would stay open when the time is up
  try {
    const file = `${profile}/DevToolsActivePort`, port = await until(() => existsSync(file) && readFileSync(file, "utf8").split("\n")[0]);
    // Leave the extension alone until it has started. Whoever talks to it in its first moments knocks it over.
    await fetch(`http://127.0.0.1:${port}/json/new?http://127.0.0.1:${server.address().port}/ready`, { method: "PUT" }); await until(() => told.includes("hidden")); told.length = 0;
    const worker = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "service_worker" && t.url.includes(ID)));
    const ws = new WebSocket(worker.webSocketDebuggerUrl), waiting = new Map(); await new Promise((done) => { ws.onopen = done; }); ws.onmessage = ({ data }) => { const m = JSON.parse(data), answer = waiting.get(m.id); if (typeof answer === "function") answer(m.result); };
    const run = (f, ...args) => new Promise((done, no) => { setTimeout(() => no(new Error("ahead: the extension doesn't answer")), 20_000); waiting.set(waiting.size + 1, done); ws.send(JSON.stringify({ id: waiting.size, method: "Runtime.evaluate", params: { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true } })); });
    const set = (...off) => run((state) => chrome.storage.local.set({ state }), { key, ...USUAL, off: ["code", ...off], sites: [] });
    await set("secrets"); await wait(500); await run((url) => { chrome.tabs.create({ url }); }, `http://127.0.0.1:${server.address().port}/list`);
    await until(() => told.length && click); await set(); await wait(500); click(); await until(() => told.length > 1);
    check(told.join() === "ahead readable,at the click hidden", `ahead: a page that was loaded before you clicked has today's switches when you get there: ${told.join(", ")}`);
    ws.close();
  } finally { b.kill(); server.closeAllConnections(); server.close(); }
}

/** The popup when things go wrong, and a new download in place of the old one. */
async function trouble() {
  const { dir, key } = await madeWith(), other = await madeWith("#font=sans&mix=secrets.bar,cuss.line"), { c, add, profile } = await person(), web = await website(), wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let w = await add(dir); const p = await c.newPage(), q = await c.newPage(), id = new URL(w.url()).host; await q.goto(web.two); await p.goto(web.one);
  const open = async () => { await p.bringToFront(); return openPopup(w, profile); }, kept = () => w.evaluate(async () => (await chrome.storage.local.get("state")).state);
  // A page that is busy for a while. Its switches still show what is on, and still work.
  const busy = p.evaluate(() => { const end = Date.now() + 30_000; while (!document.cookie.includes("enough") && Date.now() < end); return Date.now() < end; }); await wait(100);
  const t = Date.now(); let pop = await open(); const took = Date.now() - t, names = await pop.switches(); await pop.click("#parts .row:nth-child(6) .part"); const flipped = await settles(q, "readable"); await c.addCookies([{ name: "enough", value: "1", url: web.one }]);
  check((await busy) && names[0] === "This website: on" && names.filter((x) => x.endsWith(": on")).length === 9 && flipped === "readable" && (await settles(p, "readable")) === "readable", `trouble: while a page is busy the popup opens in ${took} ms, says what is on, and other pages follow it`);
  // A browser that can't save.
  await pop.evaluate(() => { chrome.storage.local.set = () => Promise.reject(new Error("full")); });
  await pop.click("#parts .row:nth-child(6) .part"); await wait(300);
  const note = await pop.evaluate(() => document.querySelector("#said").textContent), after = await pop.switches();
  check(note.includes("couldn’t save") && after[6] === "Keys and passwords: off" && (await shows(p)) === "readable" && (await kept()).off.includes("secrets"), `trouble: when the browser can't save a flip, the switch goes back and it says so: “${note}”`);
  writeFileSync(`${OUT}/popup-full.png`, await pop.picture()); await pop.close();
  // Asking whether a page can be changed leaves nothing behind on it.
  await w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, off: ["code"], sites: ["127.0.0.1"] }); await settles(p, "away"); await settles(q, "hidden"); await p.reload();
  pop = await open(); await wait(200); const trace = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--supercase") + document.fonts.size); await pop.close();
  check(trace === "0", "trouble: opening the popup on a website that is switched off leaves no trace there");
  // The browser says no to a flip. Once is no problem. When it goes on saying no, the next flip that gets through puts everything right.
  const set = (sites, ...off) => w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, off: ["code", ...off], sites }), refuse = (times) => w.evaluate((left) => { const real = chrome.scripting.updateContentScripts.bind(chrome.scripting); chrome.scripting.updateContentScripts = (x) => (left-- > 0 ? Promise.reject(new Error("no")) : real(x)); }, times);
  w.removeAllListeners("console"); await set(["localhost"]); await settles(q, "away"); await refuse(1); await set([]); const once = await settles(q, "hidden");
  await set(["localhost"]); await settles(q, "away"); await refuse(2); await set([]); await wait(400); const never = await shows(q); await set([], "secrets"); const then = await settles(q, "readable");
  check([once, never, then].join() === "hidden,away,readable", `trouble: when the browser refuses a flip, it tries again, and the next one puts every page right: ${[once, never, then].join(", ")}`);
  const color = (typos) => w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, off: ["code"], sites: [], color: { typos } }), drawn = async (enough) => { for (let i = 0; ; i++) { const now = await q.locator("#p").screenshot(); if (i === 100 || (await enough(now))) return now; await wait(100); } };
  await color("#2b87ff"); await wait(1000); const blue = await drawn(() => true); await color("#ff2d3d"); const red = await drawn((now) => !now.equals(blue)); await refuse(1); await color("#2b87ff"); const back = await drawn((now) => now.equals(blue));
  check(!red.equals(blue) && back.equals(blue), "trouble: when it refuses a new color, open pages still get it");
  await set(["127.0.0.1"], "cuss"); await settles(q, "hidden");
  // Another download, loaded over this one. The website stays off, the switches start over, and pages that are open change right away.
  const was = await q.locator("#p").screenshot(); w = await add(other.dir); await q.waitForFunction(() => document.fonts.status === "loaded"); await wait(800);
  const x = await c.newPage(); await x.goto("chrome://extensions/"); const list = await x.evaluate(() => new Promise((done) => chrome.developerPrivate.getExtensionsInfo({}, (all) => done(all.map((e) => e.id).join())))); await x.close();
  const fresh = await c.newPage(); await fresh.goto(web.two); await wears(fresh); await wait(200); const now = await q.locator("#p").screenshot();
  check(new URL(w.url()).host === id && list === id && !now.equals(was) && now.equals(await fresh.locator("#p").screenshot()), "trouble: a new download takes the place of the old one, and open pages show it right away");
  pop = await open(); const start = await pop.switches(); await pop.close(); await p.reload();
  check(start[0] === "This website: off" && start.filter((x) => x.endsWith(": on")).join() === "Cuss words: on,Keys and passwords: on" && (await shows(p)) === "away", `trouble: the website you switched off stays off, and the switches start the way the new one was made: ${start.join(", ")}`);
  w = await add(dir); await wait(800); const first = await kept();
  check(first.key === key && first.off.join() === "code" && first.sites.join() === "127.0.0.1", `trouble: go back to the first one, and its switches start over as well: ${JSON.stringify(first)}`);
  // An update: the same choices, in fonts with better rules. Another font has another file name.
  const newer = `${OUT}/newer`; await w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, look: { cuss: "bar" }, off: ["code", "spam"], sites: ["127.0.0.1"] });
  cpSync(dir, newer, { recursive: true }); for (const f of readdirSync(`${newer}/fonts`)) { cpSync(`${newer}/fonts/${f}`, `${newer}/fonts/new-${f}`); rmSync(`${newer}/fonts/${f}`); } for (const f of ["manifest.json", "font.css", "popup.css"]) writeFileSync(`${newer}/${f}`, readFileSync(`${newer}/${f}`, "utf8").replaceAll("fonts/", "fonts/new-"));
  const asked = []; q.on("request", (r) => asked.push(r.url())); w = await add(newer); const gets = await q.waitForFunction(() => performance.getEntriesByType("resource").some((x) => x.name.includes("/fonts/new-")), null, { timeout: 10_000 }).then(() => true, () => asked.some((x) => x.includes("/fonts/new-")));
  const still = await kept();
  check(gets && still.look.cuss === "bar" && still.off.join() === "code,spam" && still.sites.join() === "127.0.0.1", `trouble: an update keeps your looks, switches and websites, and open pages get its new fonts: ${gets} ${JSON.stringify(still)}`);
  await c.close(); web.close();
}

/**
 * The one for the Chrome Web Store, which starts without any website and asks where it may work. Nobody can answer the browser's own question
 * here. But a yes from the browser's page with all extensions counts too, and then the question doesn't come up.
 */
async function store() {
  execFileSync("node", ["tools/store.mjs"], { stdio: ["ignore", "ignore", "inherit"] });
  const dir = `${process.cwd()}/store/supercase`, usual = (await madeWith()).dir, read = (f) => readFileSync(`${dir}/${f}`, "utf8"), m = JSON.parse(read("manifest.json")), files = readdirSync(dir, { recursive: true }).filter((f) => statSync(`${dir}/${f}`).isFile());
  const other = files.filter((f) => !existsSync(`${usual}/${f}`) || !readFileSync(`${dir}/${f}`).equals(readFileSync(`${usual}/${f}`))).sort().join(), home = (text) => text.replace(/HOME = ".*"/, "");
  check(other === "icons/128.png,manifest.json,parts.js,welcome.css,welcome.html" && read("parts.js").includes(`HOME = "www.nickbeaird.com/supercase"`) && home(read("parts.js")) === home(readFileSync(`${usual}/parts.js`, "utf8")), `store: apart from its manifest, its icon and the page that opens first, it is the same as the download: ${other}`);
  check(!m.key && !m.host_permissions && m.permissions.join() === "activeTab,scripting,storage" && m.optional_permissions.join() === "webNavigation" && m.optional_host_permissions.join() === "<all_urls>" && m.description.length <= 132 && m.name === "Supercase", `store: its manifest asks for no website, and its ${m.description.length} letters of description fit`);

  const web = await website(), one = web.at("one"), two = web.at("two"), wait = (ms) => new Promise((done) => setTimeout(done, ms)), trace = (p) => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--supercase") + document.fonts.size);
  /** Somebody who adds it with two websites open, and then goes from one page of the first website to another. */
  const start = async (path) => {
    const { c, add, profile, browser } = await person(), opened = [], left = await c.newPage(), p = await c.newPage(), q = await c.newPage();
    await p.goto(`${one}page?${encodeURIComponent(`${two}inside`)}`); await q.goto(two);
    c.on("page", (x) => opened.push(x)); const w = await add(path), id = new URL(w.url()).host; for (let i = 0; i < 100 && !opened.length; i++) await wait(50); await wait(300);
    await left.goto(`${one}left`); await left.evaluate(() => { window.kept = "from memory"; }); await left.goto(`${one}next`);
    const list = await c.newPage(); await list.goto("chrome://extensions/");
    return { c, w, left, p, q, opened: opened.filter((x) => x !== list), yes: (...to) => list.evaluate(([id, to]) => Promise.all(to.map((x) => chrome.developerPrivate.addHostPermission(id, x))), [id, to]), menu: async (x) => { await x.bringToFront(); return openPopup(w, profile, browser, x.url()); } };
  };
  const asks = () => [...document.querySelectorAll("#site button")].map((x) => x.textContent).join(" or "), PASSWORDS = "#parts .row:nth-child(6) .part", SITE = "#site .part";

  let { c, w, left, p, q, opened, yes, menu } = await start(dir);
  const warns = await w.evaluate(() => chrome.management.getPermissionWarningsByManifest(JSON.stringify(chrome.runtime.getManifest()))), traces = [await trace(p), await trace(q)].join();
  check(!warns.length && traces === "0,0" && opened.length === 1 && opened[0].url().endsWith("/welcome.html") && (await opened[0].evaluate(asks)) === "Every website", `store: adding it comes without a warning, leaves open pages alone and opens one page that asks where it should work: ${JSON.stringify([warns, traces, opened.map((x) => x.url())])}`);
  let pop = await menu(p); const first = [await pop.evaluate(asks), (await pop.switches()).filter((x) => x.endsWith(": on")).length];
  await pop.evaluate(() => { const real = chrome.permissions.request; chrome.permissions.request = () => { chrome.permissions.request = real; return Promise.resolve(false); }; }); await pop.click("#site button"); await wait(300);
  check(first.join() === "This website or Every website,8" && (await pop.evaluate(asks)) === first[0] && (await trace(p)) === "0", `store: the menu asks on a website, and after a no it still does: ${first}`);
  // The click on the icon opened this page to the extension for a while, and that is not a yes.
  await pop.click(PASSWORDS); await wait(200); const quiet = [await trace(p)]; await pop.click(PASSWORDS); await wait(200); await p.evaluate(() => { window.kept = "from memory"; }); await p.goto(`${one}elsewhere`); quiet.push(await trace(p));
  await p.evaluate(() => { setTimeout(() => history.back(), 0); }); await p.waitForFunction(() => location.pathname === "/page"); await wait(400); quiet.push(await trace(p), await p.evaluate(() => window.kept));
  check(quiet.join() === "0,0,0,from memory", `store: without a yes, nothing gets onto that website, whatever you flip and wherever you go on it: ${quiet}`);
  await pop.close(); pop = await menu(p); await yes("*://one.localhost/*"); await pop.click("#site button"); const seen = [await settles(p, "hidden"), await settles(left, "hidden"), await trace(q), await trace(p.frames()[1])].join();
  check(seen === "hidden,hidden,0,0" && (await pop.switches())[0] === "This website: on", `store: after a yes to one website, its open pages change right away, and no other website does, not even in a frame: ${seen}`);
  await pop.click(PASSWORDS); const flips = [await settles(p, "readable"), await settles(left, "readable")]; await pop.click(PASSWORDS); flips.push(await settles(p, "hidden")); await pop.close();
  await left.evaluate(() => { setTimeout(() => history.back(), 0); }); await left.waitForFunction(() => location.pathname === "/left"); flips.push(await settles(left, "hidden"), await left.evaluate(() => window.kept));
  check(flips.join() === "readable,readable,hidden,hidden,from memory", `store: they follow the switches, and the Back button brings back a page from before the yes with the font on it: ${flips}`);
  // A color you picked is not in a file, so every page that opens has to get it from the extension.
  const key = /KEY = "(\w+)"/.exec(read("parts.js"))[1], blue = async (x) => { let n; for (let i = 0; i < 60 && !(n?.blue > 20 && n.red < 5); i++) { await wait(50); n = await dots(x, await x.locator("#p").screenshot()); } return n.blue > 20 && n.red < 5; };
  await w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, look: { cuss: "line" }, color: { cuss: "#2b87ff" }, off: ["code"], sites: [] }); const colors = [await blue(p)]; await p.goto(`${one}new`); await wears(p); colors.push(await blue(p)); await p.reload(); await wears(p); colors.push(await blue(p));
  check(colors.join() === "true,true,true", `store: a color you pick shows on open pages and on ones that open later: ${colors}`);
  pop = await menu(p); await pop.click(SITE); const off = [await settles(p, "away"), (await pop.switches())[0]]; await pop.click(SITE); off.push(await settles(p, "hidden"), await blue(p)); await pop.close(); pop = await menu(q); off.push(await pop.evaluate(asks)); await pop.close();
  check(off.join() === "away,This website: off,hidden,true,This website or Every website", `store: you can switch it off there and on again, and on another website it asks again: ${off}`);
  await w.evaluate(() => chrome.permissions.remove({ origins: ["*://one.localhost/*"] })); pop = await menu(p); const back = [await pop.evaluate(asks)]; await pop.close(); await p.goto(`${one}later`); await wait(300); back.push(await trace(p));
  check(back.join() === "This website or Every website,0", `store: when you take your yes back, new pages stay plain, even after a click on the icon: ${back}`);
  await c.close();

  // A yes to every website comes with one more thing, and this one has that from the start: only a person can say yes to it.
  const more = `${process.cwd()}/${OUT}/store-more`; cpSync(dir, more, { recursive: true }); writeFileSync(`${more}/manifest.json`, JSON.stringify({ ...m, permissions: [...m.permissions, "webNavigation"], optional_permissions: undefined }));
  ({ c, w, left, p, q, opened, yes, menu } = await start(more)); const hi = opened[0], everywhere = async () => [await settles(p, "hidden"), await settles(p.frames()[1], "hidden"), await settles(left, "hidden"), await settles(q, "hidden")].join();
  // Until the yes, it is as if you took one back: it hears that a page opened, but may not work anywhere. The click on the icon opens this page to it.
  await w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, color: { slop: "#2b87ff" }, off: ["code"], sites: [] }); pop = await menu(q); await pop.close();
  const nosy = await peek(q, `chrome-extension://${new URL(w.url()).host}/fonts/${readdirSync(`${more}/fonts`).find((f) => f.startsWith("sans"))}`); await q.reload(); await w.evaluate(() => chrome.storage.local.clear());
  check(nosy.red > 5 && !nosy.blue, `store: a website without a yes can't find out your colors, not even after a click on the icon there: ${JSON.stringify(nosy)}`);
  await yes("*://one.localhost/*", "<all_urls>"); pop = await menu(p); await pop.click("#site button"); const some = [await settles(p, "hidden"), await shows(p.frames()[1])].join(); await pop.close();
  await hi.bringToFront(); await hi.locator("#site button").click(); const everything = await everywhere(), says = await hi.locator("#site").innerText(); pop = await menu(q); const names = await pop.switches(); await pop.close();
  check(some === "hidden,away" && everything === "hidden,hidden,hidden,hidden" && says === "It’s on. Go to any website." && names[0] === "This website: on", `store: after a yes to every website, every open page changes, and so do the frames in them: ${some} | ${everything} | ${says}`);
  // The browser closed before the yes got through to its rules, and starts again.
  const rule = (matches) => w.evaluate(async (matches) => { if (matches) await chrome.scripting.updateContentScripts([{ id: "supercase", persistAcrossSessions: true, matches }]); else await chrome.runtime.onStartup.dispatch(); return (await chrome.scripting.getRegisteredContentScripts())[0].matches.join(); }, matches), rules = [await rule(["*://one.localhost/*"])];
  await rule(); for (let i = 0; i < 40 && !rules[1]?.includes("<all_urls>"); i++) { await wait(50); rules[1] = await rule(); } await q.goto(`${two}later`); rules.push(await settles(q, "hidden"));
  check(rules.join(" | ") === "*://one.localhost/* | *://one.localhost/*,<all_urls> | hidden", `store: and if the browser closed right after that yes, the next start puts it right: ${rules.join(" | ")}`);
  await hi.screenshot({ path: `${OUT}/store-welcome.png` }); await c.close(); web.close();
}

const LIMIT = Number(process.env.LIMIT ?? 600); // seconds. A fast computer needs about twenty, GitHub's needs 200 to 260
/** Flips switches while eight tabs keep loading pages. However it falls, every page has to end up the way the switches are. */
async function flipping() {
  const b = await chromium.launch(), page = await b.newPage({ acceptDownloads: true });
  await open(page, { complain: complain("flipping") });
  const dir = unpack(await download(page, "extension", "flipping"), "flipping"), web = await website(), key = /KEY = "(\w+)"/.exec(readFileSync(`${dir}/parts.js`, "utf8"))[1];
  await b.close();
  const { c, add } = await person(), w = await add(dir), tabs = await Promise.all(Array.from({ length: 8 }, () => c.newPage())), wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const states = [{ off: ["code"], sites: [] }, { off: ["code"], look: { cuss: "line" }, color: { cuss: "#2b87ff" }, sites: [] }, { off: ["code"], sites: ["127.0.0.1"] }], looks = [/"cv03" 0/, /"cv14"/, /^Georgia normal$/], wrong = [], faded = [];
  for (let i = 1; i <= 24; i++) {
    const n = i % 3;
    await Promise.all([wait(Math.random() * 25).then(() => w.evaluate((state) => chrome.storage.local.set({ state }), { key, ...USUAL, ...states[n] })), ...tabs.map((p) => wait(Math.random() * 45).then(() => p.goto(`${web.one}${i}`)))]);
    const right = await Promise.all(tabs.map((p) => p.waitForFunction((re) => { const s = getComputedStyle(document.querySelector("#p")); return new RegExp(re).test(`${s.fontFamily} ${s.fontFeatureSettings}`); }, looks[n].source, { timeout: 15_000 }).then(() => true, () => false)));
    if (right.includes(false)) wrong.push(`${right.filter((x) => !x).length} in round ${i}`);
    if (n === 1) for (const p of tabs) { await wears(p); let seen; for (let k = 0; k < 20 && !(seen?.blue > 20 && seen.red < 5); k++) { await wait(50); seen = await dots(p, await p.locator("#p").screenshot()); } if (!(seen.blue > 20 && seen.red < 5)) faded.push(`${JSON.stringify(seen)} in round ${i}`); }
  }
  check(!faded.length, `switches: 64 of them also get the color you picked at that moment${faded.length ? `, except ${faded.join(", ")}` : ""}`);
  check(!wrong.length, `switches: ${24 * tabs.length} pages that load during a flip all end up right${wrong.length ? `, except ${wrong.join(", ")}` : ""}`);
  await c.close(); web.close();
}

const busy = new Set();
setTimeout(() => { console.log(`  FAIL took longer than ${LIMIT} seconds: ${[...busy].join(", ")}`); process.exit(1); }, LIMIT * 1000);
const each = (go) => Object.entries({ chromium, webkit, firefox }).map((x) => Object.defineProperty(() => go(...x), "name", { value: `${go.name} ${x[0]}` }));
/** The slow ones first, and only as many at a time as this computer can take. With a browser too many, clicks and downloads wait for each other until they time out. */
const todo = [
  switches, frames, ahead, trouble, flipping, ...(process.env.WEBSITE ? [] : [store]), () => extension(false), () => extension(true), links, tabs, settings, ...each(rows), ...each(hides), ...each(sizes), ...each(downloads), ...each(packer), ...each(theme), ...each(questions), ...each(keyboard), ...each(back),
  () => look("desktop", { width: 1440, height: 900 }, { colorScheme: "dark" }), () => look("light", { width: 1440, height: 900 }, { colorScheme: "light" }), () => look("phone", { width: 390, height: 844 }, { colorScheme: "dark", hasTouch: true, isMobile: true }),
];
const some = todo.filter((go) => new RegExp(process.env.ONLY ?? "").test(go.name || String(go))); // ONLY="links|firefox" for a few of them
await Promise.all(Array.from({ length: Math.max(2, availableParallelism()) }, async () => { for (let go; (go = some.shift()); ) { const name = go.name || String(go); busy.add(name); await go(); busy.delete(name); } }));
process.exit(failed ? 1 : 0);
