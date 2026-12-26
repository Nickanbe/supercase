// Types into the real page, key by key, and checks that it ends up looking exactly like the same text set in one go.
// Browsers shape text differently while someone types, so a font can look right on a page and still fail in a text box.
import { chromium, firefox, webkit } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { open, wearing } from "./site.mjs";

// `typedOnly` lines are only right when they are typed from left to right. The README says why.
const { lines, typedOnly } = JSON.parse(readFileSync(new URL("./lines.json", import.meta.url), "utf8")), LINES = [...lines, ...typedOnly];
const FIELDS = { "t-area": "text area", "t-input": "one-line box", "t-edit": "editable page" }, only = process.argv[2], PIECE = 10;
if (process.env.DUMP) mkdirSync("test/out/typing", { recursive: true });
let failed = 0;
const totals = new Map();

async function run(name, type, id, some) {
  // Chromium repaints only the part of a line that changed, and on Linux a few dots at the edge of that part come out a hair lighter. Painting all of it lets pictures be compared dot for dot.
  const browser = await type.launch(name === "chromium" ? { args: ["--disable-partial-raster"] } : {}), page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // Playwright adds a style of its own for each screenshot, and WebKit reports that as blocked. test/page.mjs checks the page without screenshots.
  await open(page, { complain: (m) => { if (m.startsWith("Refused to apply a stylesheet")) return; failed++; console.log(name, "complained:", m.slice(0, 300)); } });

  // The three places people type, in the page's live font.
  await page.evaluate(() => {
    const font = document.querySelector("#text").style.fontFamily;
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;inset:0;background:#000;z-index:9;padding:20px;display:grid;gap:20px;align-content:start";
    wrap.innerHTML = `<textarea id="t-area" spellcheck="false"></textarea><input id="t-input" spellcheck="false"><div id="t-edit" contenteditable="true" spellcheck="false"></div>`;
    for (const el of wrap.children) el.style.cssText = `font:24px/1.6 ${font};color:#fff;background:#000;caret-color:transparent;border:0;outline:0;width:1200px;height:60px;padding:4px;white-space:pre;overflow:hidden`;
    document.body.append(wrap);
  });
  await wearing(page, "#t-area, #t-input, #t-edit");

  const box = page.locator(`#${id}`), press = async (key, times) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); };
  const settle = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))), shot = async () => { await settle(); return box.screenshot(); };
  const set = (text) => box.evaluate((el, t) => { if ("value" in el) el.value = t; else el.textContent = t; }, text);
  // Put the caret there by script: on a Mac the Home key moves it in Chromium but not in Firefox or WebKit. And check that the text really changed.
  const go = (n) => box.evaluate((el, n) => {
    if ("value" in el) return el.setSelectionRange(n, n);
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walk.nextNode();
    while (node && n > node.data.length) { n -= node.data.length; node = walk.nextNode(); }
    getSelection().collapse(node ?? el, node ? n : 0);
  }, n);
  const holds = async (text) => { const now = await box.evaluate((el) => ("value" in el ? el.value : el.textContent).replaceAll("\u00a0", " ")); if (now !== text) throw new Error(`${name} ${id}: expected “${text}” but the box holds “${now}”`); };

  const where = `${name} ${browser.version()}, ${FIELDS[id]}`, tally = totals.get(where) ?? { typed: 0, edited: 0, erased: 0, bad: [] };
  totals.set(where, tally);
  for (const line of some) {
    await set(""); await set(line); await box.focus();
    const want = await shot(), looksRight = async () => (await shot()).equals(want);
    const count = async (kind, right) => {
      if (right) { tally[kind]++; return; }
      tally.bad.push(`${kind}: ${line}`); failed++;
      if (process.env.DUMP) for (const [what, picture] of [["want", want], [kind, await shot()]]) writeFileSync(`test/out/typing/${name}-${id}-${LINES.indexOf(line)}-${what}.png`, picture);
    };

    // Typed from nothing.
    await set(""); await box.focus(); await page.keyboard.type(line);
    await count("typed", await looksRight());

    // Each word in turn changed and put back, with the rest of the line already there: a letter put inside it, one after it, and the whole word typed again.
    if (!typedOnly.includes(line)) {
      let right = true;
      for (const { index, 0: word } of line.matchAll(/\S+/g)) {
        const before = line.slice(0, index), after = line.slice(index + word.length);
        for (const at of new Set([1, word.length])) {
          await go(index + at); await page.keyboard.type("x"); await holds(before + word.slice(0, at) + "x" + word.slice(at) + after);
          await press("Backspace", 1); right &&= await looksRight();
        }
        await go(index + word.length); await press("Backspace", word.length); await holds(before + after);
        await page.keyboard.type(word); await holds(line); right &&= await looksRight();
      }
      await count("edited", right);
    }

    // Half the line erased and typed again.
    const half = line.length - (line.length >> 1);
    await go(line.length); await press("Backspace", line.length - half); await holds(line.slice(0, half));
    await page.keyboard.type(line.slice(half)); await count("erased", await looksRight());
  }
  await browser.close();
}

// Cut into pieces, as many at a time as this computer can take.
const jobs = Object.entries({ chromium, webkit, firefox }).filter(([name]) => !only || only === name).flatMap(([name, type]) => Object.keys(FIELDS).flatMap((id) => Array.from({ length: Math.ceil(LINES.length / PIECE) }, (_, i) => () => run(name, type, id, LINES.slice(i * PIECE, (i + 1) * PIECE)))));
await Promise.all(Array.from({ length: Math.max(2, Math.floor(availableParallelism() * 0.7)) }, async () => { for (let job; (job = jobs.shift()); ) await job(); }));
for (const [where, r] of [...totals].sort()) {
  console.log(`${where}: typed ${r.typed}/${LINES.length}, every word edited ${r.edited}/${lines.length}, erased and retyped ${r.erased}/${LINES.length}`);
  for (const b of r.bad) console.log("    differs ·", b);
}
process.exit(failed ? 1 : 0);
