// How well does it do? Runs the finished font over public texts and counts what it hides and marks. The README has the results.
//   uv run test/numbers.py <folder>     once, to get the texts ready. It says where to find them
//   bun test/numbers.ts <folder>        takes about three minutes
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { buildFont } from "../src/engine/build";
import { DEFAULTS } from "../src/parts/index";
import { readable } from "./judge";
import { loadBase, shaper } from "./shape";

type Text = { text: string; spans: [from: number, to: number, label: string][] };
type Job = { file: string; parts: string[]; from: number; every: number; width: number };
type Counts = Record<string, number>;

// Everything the font says it hides, under the name the test data has for it.
const KINDS: Record<string, string> = {
  email: "Email addresses", phone_number: "Phone numbers", fax_number: "Phone numbers", ssn: "Social Security numbers", credit_debit_card: "Card numbers", ipv4: "IP addresses",
  pin: "PINs", api_key: "API keys", password: "Passwords", cvv: "Card security codes",
};
const PARTS = DEFAULTS.filter((x) => x !== "own"), SOLID = /[\p{L}\p{N}]/u;
// Phone numbers the way Americans write them, or with a plus in front. The part doesn't look for others, and in this data one in seven is.
const FAMILIAR = /^(\+|1[ .-])|^\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(\s?x\d+)?$/, kindOf = (label: string, value: string) => (KINDS[label] === "Phone numbers" && !FAMILIAR.test(value) ? "Phone numbers, other ways" : KINDS[label]);

/** The lines of a text and where they start, wrapped after `width` letters like a browser does it: after a space, or after a hyphen inside a word. Longer words are cut. Browsers read every line on its own. */
function lines(text: string, width: number): [at: number, line: string][] {
  const out: [number, string][] = []; let start = 0;
  for (const all of text.split("\n")) {
    const end = (i: number) => { while (all[i - 1] === " ") i--; return i; }; // spaces may stick out
    let from = 0;
    while (width && all.length - from > width) {
      let cut = 0;
      for (let i = from + 1; i < all.length && end(i) - from <= width; i++) if ((all[i - 1] === " " && all[i] !== " ") || (all[i - 1] === "-" && SOLID.test(all[i - 2] ?? "") && SOLID.test(all[i]))) cut = i;
      cut ||= from + width; out.push([start + from, all.slice(from, Math.max(from, end(cut)))]); from = cut;
    }
    out.push([start + from, all.slice(from)]); start += all.length + 1;
  }
  return out;
}

function count({ file, parts, from, every, width }: Job): Counts {
  const base = loadBase("sans"), sees = parts.map((p) => shaper(buildFont(base, { parts: p.split("+").map((id) => ({ id: id as (typeof PARTS)[number] })) }), base.info)), n: Counts = {}, add = (k: string, by = 1) => { n[k] = (n[k] ?? 0) + by; };
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    if (!line || i % every !== from) return;
    const { text, spans } = JSON.parse(line) as Text; add("texts"); add("words", text.split(/\s+/).filter(Boolean).length);
    parts.forEach((part, k) => {
      const hidden = new Uint8Array(text.length); let marks = 0;
      for (const [start, l] of lines(text, width)) {
        const seen = sees[k](l), changed = seen.map((g) => g.as !== "p" && !g.as.startsWith("glyph"));
        seen.forEach((g, j) => {
          if (changed[j] && !changed[j - 1]) marks++;
          if (g.as !== "hide" && g.as !== "blur") return;
          let end = j + 1; while (seen[end]?.at === g.at) end++;
          hidden.fill(1, start + g.at, start + (seen[end]?.at ?? l.length));
        });
      }
      add(`${part}: marks`, marks); for (const x of [1, 2, 3, 4]) if (marks >= x) add(`${part}: ${x} or more`);
      if (!spans.length) return;
      const known = new Uint8Array(text.length);
      for (const [a, b, label] of spans) {
        known.fill(1, a, b);
        if (!KINDS[label]) continue;
        const kind = kindOf(label, text.slice(a, b));
        add(`${kind}: all`); if (!readable(text, a, b, label, hidden)) add(`${kind}: hidden`);
      }
      for (let j = 0; j < text.length; j++) if (hidden[j] && SOLID.test(text[j])) { add("letters hidden"); if (!known[j]) add("letters hidden for nothing"); }
    });
  });
  return n;
}

if (!isMainThread) parentPort!.postMessage(count(workerData as Job));
else {
  const folder = process.argv[2], every = Math.max(2, Math.min(12, availableParallelism() - 4));
  const run = async (name: string, parts: string[], width = 0) => {
    const all = await Promise.all(Array.from({ length: every }, (_, from) => new Promise<Counts>((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: { file: `${folder}/${name}.jsonl`, parts, from, every, width } satisfies Job }); w.on("message", done); w.on("error", fail); })));
    const sum: Counts = {}; for (const n of all) for (const [k, v] of Object.entries(n)) sum[k] = (sum[k] ?? 0) + v;
    return sum;
  };
  const n = (x = 0) => x.toLocaleString("en"), percent = (a = 0, b = 1) => `${(Math.floor((1000 * a) / b) / 10).toFixed(1)}%`; // rounded down

  const WIDTH = 75, pii = await run("test", ["private+secrets"]), wrapped = await run("test", ["private+secrets"], WIDTH);
  console.log(`Private details and keys in ${n(pii.texts)} made-up documents (Nemotron-PII, the half that was not used to improve the rules), first with every paragraph on one line, then in lines of ${WIDTH} letters`);
  for (const kind of new Set(Object.values(KINDS).flatMap((k) => (k === "Phone numbers" ? [k, `${k}, other ways`] : [k])))) console.log(`  ${kind.padEnd(26)} ${[pii, wrapped].map((x) => percent(x[`${kind}: hidden`], x[`${kind}: all`]).padStart(6)).join(" ")} of ${n(pii[`${kind}: all`])}`);
  console.log(`  ${percent(pii["letters hidden for nothing"], pii["letters hidden"])} of the letters it hides are not marked as anything private in the data`);

  const people = await run("human-chunk-2", PARTS);
  console.log(`\nMarks in ${n(people.words)} words written by people (HAP-E)`);
  for (const p of PARTS) console.log(`  ${p.padEnd(26)} ${n(people[`${p}: marks`])}`);

  console.log("\nAI slop: squiggles per 1,000 words, and texts of about 500 words with three or more");
  for (const [who, x] of [["People", people], ["GPT-4o", await run("gpt-4o-2024-08-06", ["slop"])], ["Llama 3 70B", await run("llama-3-70B-Instruct", ["slop"])]] as const)
    console.log(`  ${who.padEnd(26)} ${((1000 * x["slop: marks"]) / x.words).toFixed(2)}   ${percent(x["slop: 3 or more"], x.texts)}`);
  process.exit(0);
}
