import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { buildFont } from "../src/engine/build";
import { DEFAULTS } from "../src/parts/index";
import { DANGER } from "../src/parts/lists/danger";
import { EXACT, GRAMMAR } from "../src/parts/lists/grammar";
import { CUSS, SLOP, SPAM } from "../src/parts/lists/words";
import { loadBase } from "./shape";
import { typist } from "./typist";

// Whatever someone does to a line, it must end up looking like the same line set in one go.
const { lines, typedOnly } = JSON.parse(readFileSync("test/lines.json", "utf8")) as Record<"lines" | "typedOnly", string[]>;
const t = typist(buildFont(loadBase("sans"), { parts: DEFAULTS.map((id) => ({ id })), words: ["bitcoin", "circle back"] }));

/** Type a line from nothing, take half of it away again and put it back. */
function typed(line: string): string[] {
  const want = t.fresh(line), half = line.length >> 1, bad: string[] = [];
  let s = t.fresh(line[0]);
  for (let i = 2; i <= line.length; i++) s = t.edit(s, line.slice(0, i));
  if (!t.same(s, want)) bad.push(`typed: ${line}`);
  for (let i = line.length - 1; i >= half; i--) s = t.edit(s, line.slice(0, i));
  for (let i = half + 1; i <= line.length; i++) s = t.edit(s, line.slice(0, i));
  if (!t.same(s, want)) bad.push(`half typed again: ${line}`);
  return bad;
}

/** Every edit that ends in this line and leaves it looking wrong. The changed place is in [brackets]. */
function wrong(line: string, everywhere: boolean): string[] {
  const want = t.fresh(line), bad = typed(line), check = (got: typeof want, what: string) => { if (!t.same(got, want)) bad.push(what); };
  const put = (i: number, c: string) => check(t.edit(t.fresh(line.slice(0, i) + c + line.slice(i)), line), `taken out: ${line.slice(0, i)}[${c}]${line.slice(i)}`);
  if (everywhere) for (let i = 0; i <= line.length; i++) {
    for (const c of "x ") put(i, c);
    if (i < line.length) check(t.edit(t.fresh(line.slice(0, i) + line.slice(i + 1)), line), `put back: ${line.slice(0, i)}[${line[i]}]${line.slice(i + 1)}`);
  }
  for (const m of line.matchAll(/\S+/g)) {
    const a = line.slice(0, m.index), b = line.slice(m.index + m[0].length), where = `${a}[${m[0]}]${b}`;
    if (!everywhere) { put(m.index + 1, "x"); put(m.index + m[0].length, "x"); }
    check(t.edit(t.fresh(`${a}zzzz${b}`), line), `swapped: ${where}`);
    let s = t.fresh(a + b);
    for (let k = 1; k <= m[0].length; k++) s = t.edit(s, a + m[0].slice(0, k) + b);
    check(s, `retyped: ${where}`);
  }
  return bad;
}

test("any edit anywhere in these lines", { timeout: 60_000 }, () => { expect(lines.flatMap((x) => wrong(x, true))).toEqual([]); });

test("the same lines after something long and solid, where the text may be split in the middle of a line", () => {
  expect(lines.flatMap((x, i) => [0, 1, 2, 3].flatMap((k) => typed(`${"x".repeat((i * 7 + k * 16) % 61)};${x}`)))).toEqual([]);
});

test("letters in a row that are too many for a word, where the text may be split in the middle of them", () => {
  let r = 5;
  const next = (n: number) => (r = (r * 48271) % 2147483647) % n, made = (n: number, letters: string) => Array.from({ length: n }, () => letters[next(letters.length)]).join("");
  const texts = ["abcdefghijklmnopqrstuvwxyz", "0123456789abcdef", "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"].flatMap((letters) => [70, 101, 150].flatMap((n) => {
    const x = made(n, letters);
    return [`password: ${x} ok`, `${x}xPassword: hunter2 ok`, `token eyJ${x} ok`, `${x} 415-555-0132 fuck${x} circle back`, `the ${x} recieve nick@example.com`];
  }));
  expect(texts.flatMap(typed)).toEqual([]);
});

// Chromium only looks at the words next to a change, so a label typed in front of a whole phrase hides its first word and not the rest. See the README.
test("hidden phrases, typed from left to right", () => { expect(typedOnly.flatMap(typed)).toEqual([]); });

test("a label typed in front of a word that is already there", () => {
  for (const label of ["password:", "Passcode:", "passphrase =", "pw:", "password2:"]) for (const [before, after] of [["my ", " hunterhunter ok"], ["my ", "hunterhunter ok"]]) {
    const all = after.startsWith(" ") ? label : `${label} `;
    let s = t.fresh(before + after);
    for (let k = 1; k <= all.length; k++) s = t.edit(s, before + all.slice(0, k) + after);
    expect.soft(t.same(s, t.fresh(s.text)), s.text).toBe(true);
  }
});

const phrases = [...CUSS, ...SLOP, ...SPAM, ...DANGER, ...[...GRAMMAR, ...EXACT].map((p) => p[0])].filter((x) => x.trim().includes(" ")).map((x) => `so ${x.replace(/([^\\])\*$/, "$1s").replace("\\*", "*").trim()} ok`);
test("every phrase on every list, edited word by word", { timeout: 60_000 }, () => { expect(phrases.flatMap((x) => wrong(x, false))).toEqual([]); });
