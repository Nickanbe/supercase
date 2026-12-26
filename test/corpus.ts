// Runs real writing through each part on its own and lists what it marked, most common first.
// Anything in the list that a person would not have marked is a mistake in the part.
//   bun test/corpus.ts <part or "all"> <files…>
import { readFileSync } from "node:fs";
import { buildFont } from "../src/engine/build";
import { DEFAULTS } from "../src/parts/index";
import { loadBase, shaper, type Seen } from "./shape";

const [which, ...files] = process.argv.slice(2), base = loadBase("sans"), top = Number(process.env.TOP ?? 40);
const text = files.map((f) => readFileSync(f, "utf8")).join("\n\n");
const prose = files.every((f) => f.endsWith(".txt"));
const pieces = (prose ? text.split(/\r?\n\s*\r?\n/).map((p) => p.replace(/\s*\r?\n\s*/g, " ")) : text.split(/\r?\n/)).map((p) => p.trim()).filter((p) => p && p.length < 4000);
const count = prose ? pieces.reduce((n, p) => n + p.split(/\s+/).length, 0) : pieces.length;

/** Runs of glyphs that no longer show the plain letter, with the text that was typed and the text that is shown. */
function marks(glyphs: Seen[], typed: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < glyphs.length; ) {
    const changed = (g: Seen) => g.as !== "p" && !g.as.startsWith("glyph");
    if (!changed(glyphs[i])) { i++; continue; }
    let j = i;
    while (j < glyphs.length && changed(glyphs[j])) j++;
    const from = typed.slice(glyphs[i].at, glyphs[j]?.at ?? typed.length), shown = glyphs.slice(i, j).map((g) => (g.as === "hide" || g.as === "blur" ? "▒" : g.ch)).join("");
    out.push(shown.includes("▒") || shown === from ? from : `${from} → ${shown}`);
    i = j;
  }
  return out;
}

console.log(`${files.length} files, ${count.toLocaleString("en")} ${prose ? "words" : "lines"}`);
for (const id of which === "all" ? DEFAULTS.filter((x) => x !== "own") : which.split(",")) {
  const see = shaper(buildFont(base, { parts: [{ id }] }), base.info), found = new Map<string, number>(), t = performance.now();
  for (const p of pieces) for (const m of marks(see(p), p)) found.set(m, (found.get(m) ?? 0) + 1);
  const total = [...found.values()].reduce((a, b) => a + b, 0), list = [...found].sort((a, b) => b[1] - a[1]);
  console.log(`\n${id}: ${total} marks, ${found.size} different, ${((performance.now() - t) / 1000).toFixed(1)} s\n   ${list.slice(0, top).map(([m, n]) => `${m.slice(0, 60)}${n > 1 ? ` ×${n}` : ""}`).join(" | ")}`);
}
