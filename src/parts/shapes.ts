// Parts that recognise things by their shape, not from a list: private details, big numbers and code. Keys and passwords are in secrets.ts.
import type { Form } from "../engine/glyphs";
import { BACKWARDS, CONTEXT, SWAP } from "../engine/rules";
import { backwards, chain, classRules, single, type Act, type Rule } from "../engine/tables";
import { Alphabet, type Dark, type Writer } from "../engine/writer";
import { KEYWORDS, NUMBERED } from "./lists/code";

export const DIGITS = "0123456789", SPACE = " \u00a0";

export function privateDetails(w: Writer, look: Dark) {
  const { g } = w, word = w.info.word, name = w.live(word + "-_"), dot = g.some(".", "p"), num = w.live(DIGITS);

  // Email addresses. Start from the @, then spread right through the domain and left through the name. In a web address the @ is written %40.
  w.rules.step(CONTEXT, [chain([name], ["%", "4", "0"].map((c) => g.some(c, "p")), [name], [[0, w.mark("t")]])]);
  const mail = w.cover(look), a = new Alphabet((s) => (s === "w" ? name : s === "@" ? [...g.some("@", "p"), ...g.some("%", "t", "b", "r")] : g.some(s, "p"))), rules: Rule[] = [];
  // Up to the first dot: "@example.co". A one-letter part needs one more dot after it: "@x.y.z".
  for (let n = 1; n <= 58; n++) for (const end of [".ww", ".w.w"]) rules.push({ before: [a.id("w")], seq: [..."@" + "w".repeat(n) + end].map((s) => a.id(s)), peek: n + end.length, acts: [[0, mail.hide]] });
  // "react@18.12.0" is a version, not an address.
  const at = [g.some("@", "p")], versions = [1, 2, 3].flatMap((n) => [[], [g.some("v", "p")]].map((v) => chain([], at, [...v, ...new Array<number[]>(n).fill(num), dot, num])));
  w.rules.step(CONTEXT, [...versions, ...classRules(a.classes, rules)]);
  w.rules.step(CONTEXT, [chain([mail.on], [name], [], [[0, mail.hide]]), chain([mail.on], [dot], [w.live(word)], [[0, mail.hide]])]);
  w.rules.step(BACKWARDS, [backwards(mail.over([...name, ...g.some(".+%", "p")]), [mail.on]), backwards(mail.over(g.some("'’", "p")), [mail.on], [name])]); // o'brien@…

  // Numbers with a fixed shape. d is a digit, D is the last digit of a group, so "ddD-dD-dddD" can only be 3-2-4.
  const shapes: string[] = ["ddD-dD-dddD", "ddD dD dddD"], extended: string[] = [];
  for (const s of "- ") for (const card of ["dddD dddD dddD dddD", "dddD dddddD ddddD", "dddD dddddD dddD"]) shapes.push(card.replaceAll(" ", s)); // Visa, Amex, Diners
  const group = ["D", "dD", "ddD"];
  for (const p of group) for (const q of group) for (const r of group) for (const s of group) if (p + q + r + s !== "DDDD") shapes.push([p, q, r, s].join("."));
  for (const start of ["", "+D ", "+D-", "+D.", "+dD ", "+dD-", "+ddD ", "+ddD-", "D ", "D-", "D."])
    for (const area of ["ddD-", "ddD.", "ddD ", "(ddD) ", "(ddD)", "(ddD)-"]) for (const s of "-. ") {
      shapes.push(`${start}${area}ddD${s}dddD`);
      if (!/^\+(d|D\.)/.test(start)) extended.push(`${start}${area}ddD${s}dddd`); // 415-555-0132x123
    }
  const b = new Alphabet((s) => (s === "d" ? g.some(DIGITS, "p") : s === "D" ? g.some(DIGITS, "f") : g.some(g.alike(s), "p")));
  const number = (s: string): Rule => ({ seq: [...s].map((c) => b.id(c)), acts: [[0, w.each(s.length, mail.hide)]] }), extension = [g.some("xX", "p"), num];
  const inside = w.within([...w.wordAnyForm, ...g.some("_#$€£.", "p")], w.live(DIGITS), { block: w.live(word) });
  // A row of 15 or 16 digits that starts the way card numbers do.
  const digit = g.some(DIGITS, "p"), last = g.some(DIGITS, "f");
  const long = (first: string, n: number) => chain([], [g.some(first, "p"), ...new Array<number[]>(n - 2).fill(digit), last], [], [[0, w.each(n, mail.hide)]]);
  // A US phone number typed as plain digits. The biggest numbers computers count to look the same.
  const area = g.some("23456789", "p"), phone = [area, digit, digit, area, ...new Array<number[]>(5).fill(digit), last], hide = (seq: number[][], after: number[][] = []) => chain([], seq, after, [[0, w.each(seq.length, mail.hide)]]);
  const limits = ["2147483647", "2147483648", "4294967295", "4294967296"].map((x) => chain([], [...x].map((c, i) => g.some(c, i < 9 ? "p" : "f"))));
  // "SSN: 123456789" has only its label to go by. A ~ is a space or a sign, up to four in a row.
  const label = new Alphabet((s) => (s === "~" ? g.some(SPACE + ":#=-.(\"'", "p") : g.some(g.alike(s), "p", "f"))), ssns = ["ssn", "social~security~number", "social~security~no", "social~security"];
  const ssn = ssns.flatMap((x) => ["~", "~~", "~~~", "~~~~", "~is~", "~is~~"].map((gap): Rule => ({ before: [...x + gap].map((c) => label.id(c)), seq: [1, 1, 1, 1, 1, 1, 1, 1, 2], acts: [[0, w.each(9, mail.hide)]] })));
  w.tie(["social security number is", "ssn is"]); w.keepTogether(":#=-.", ":#=-.(\"'");
  const list = shapes.sort((x, y) => y.length - x.length).map(number);
  w.rules.step(CONTEXT, [
    ...classRules([digit, last], ssn, { back: label.classes }), ...inside, ...limits, ...classRules(b.classes, list), ...classRules(b.classes, extended.map((s): Rule => ({ ...number(s), after: [1, 2] })), { ahead: extension }), hide([...phone.slice(0, 9), digit], extension),
    long("23456", 16), long("3", 15), chain([g.some("+", "p")], [digit]), hide(phone), hide([g.some("1", "p"), ...phone]),
  ]);

  // Phone numbers from anywhere, as long as they start with a plus.
  const abroad = w.cover(look), any = w.live(DIGITS), sep = g.some(SPACE + "-.()", "p");
  w.rules.step(CONTEXT, [
    chain([w.wordAnyForm], [g.some("+", "p")]),
    chain([], [g.some("+", "p")], [any, ...new Array<number[]>(8).fill([...any, ...sep])], [[0, abroad.hide]]),
    chain([abroad.on], [any], [], [[0, abroad.hide]]),
    chain([abroad.on], [sep], [any], [[0, abroad.hide]]),
    chain([abroad.on], [sep], [sep, any], [[0, abroad.hide]]),
    chain([mail.on], [extension[0]], [num], [[0, mail.hide]]), chain([mail.on], [num], [], [[0, mail.hide]]),
    chain([], [g.some("%", "t")], [], [[0, w.to("t", "p")]]),
  ]);
  w.keepTogether(DIGITS + ")", DIGITS + "(");
  w.notice(DIGITS + "(");
}

/** 1234567 shown as 1,234,567. Counts from the right, three digits at a time. */
export function bigNumbers(w: Writer) {
  const { g } = w, { d0, d1, d2, dc } = w.info.digits;
  const run = (at: number) => Array.from({ length: 10 }, (_, i) => at + i), plain = [...DIGITS].map((d) => g.at(d)), last = [...DIGITS].map((d) => g.at(d, "f"));
  const swap = (from: number[], to: number[]) => from.map((x, i): [number, number] => [x, to[i]]), live = [...plain, ...last];
  const skip = [[0, w.mark("t")]] as [number, number][], capital = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  // "Order 1234567" and "port 27017" are names, not amounts, and so is "482913 is your code". A # is any digit.
  const a = new Alphabet((s) => w.live(s === "#" ? DIGITS : g.alike(s))), names = NUMBERED.flatMap((n) => [" ", ": ", " is "].map((x) => n + x));
  w.rules.step(CONTEXT, [
    ...w.midWord(),
    ...classRules(a.classes, [...names.map((n): Rule => ({ seq: [...n, "#"].map((c) => a.id(c)), acts: [[n.length, w.mark("t")]] })), ...[5, 6, 7, 8].map((n): Rule => ({ seq: [..."#".repeat(n), ..." is your"].map((c) => a.id(c)), acts: skip }))]),
  ]);
  w.tie([...NUMBERED.map((n) => `${n} is`), "is your"]); w.anyAfter([...NUMBERED, ...NUMBERED.map((n) => `${n} is`)]);
  // Leave alone: decimals, codes, versions, dates, web addresses, leading zeros and US postcodes. And 12345,67: there the comma is a decimal point.
  const comma = Array.from({ length: 12 }, (_, i) => i + 4).flatMap((n) => [1, 2].map((d): Rule => ({ seq: [...new Array<number>(n).fill(1), 2, 3, d], peek: n + 2, acts: skip })));
  w.rules.step(CONTEXT, [
    chain([plain], [live]), ...w.within([...w.wordAnyForm.filter((x) => !plain.includes(x)), ...g.some(".,#/_-:=&%@+\\", "p")], live, { block: w.live(w.info.word), act: w.to("p", "t") }), // nor in a number with 64 digits
    ...classRules([plain, last, g.some(",", "p")], comma),
    chain([], [g.some("0", "p")], [live], skip),
    chain([g.some(capital, "p"), g.some(capital, "f"), g.some(SPACE, "p")], [plain], [], skip),
  ]);
  w.rules.step(BACKWARDS, [
    backwards(swap(plain, run(d1)), [[...run(d0), ...run(dc)]]), backwards(swap(plain, run(d2)), [run(d1)]),
    backwards(swap(plain, run(dc)), [run(d2)]), backwards(swap(last, run(d0))),
  ]);
  w.keepTogether(capital, DIGITS);
  w.notice(DIGITS);
  const back = w.rules.helper("no comma", SWAP, () => [single(swap(run(dc), plain))]);
  w.rules.step(CONTEXT, [chain([[...run(d1), ...run(d2)]], [run(dc)]), chain([], [run(dc)], [run(d2), run(d1), run(d0)], [[0, back]])]); // 2026 stays 2026
  w.rules.step(SWAP, [single([...swap(run(d0), last), ...swap(run(d1), plain), ...swap(run(d2), plain), ...g.move("t", "p")])]);
}

/** The colors for code: strings, comments, keywords, numbers and function names. Whole letters wear these, so they have to be readable on black and on white. */
export const INKS = ["#009a45", "#8a8a8a", "#e0309a", "#e65100", "#1f7aff"] as const;

/** Strings, comments, keywords, numbers and function names, without knowing the language. */
export function codeColours(w: Writer) {
  const { g } = w, word = w.live(w.info.word + "_"), quote = (c: string) => g.some(c, "p");
  const [str, com, kw, num, fn] = INKS.map((c) => w.slot("ink", c));
  const put = (f: typeof str) => [[0, w.mark(f)]] as [number, number][], close = [[0, w.to("p", "f")]] as [number, number][];
  w.wholeLines = true;
  // Strings and comments run on from letter to letter. Other parts may have marked or hidden some of those, and such a letter doesn't show what
  // it is in. So the letter after them looks past them, up to 60 in a row. Where that finds nothing, a quote mark ends something: it never
  // starts a string there. All that takes 180 rules. The few letters that need them get a shape of their own first, which keeps the others quick.
  const after = kw, afterEnd = num, late = g.all(after, afterEnd); // nothing wears these two yet
  const mine = [g.all(com), g.all(str), g.all("t")], known = new Set([...g.all("p", "f"), ...late, ...mine.flat()]), marked = Array.from({ length: w.info.glyphs }, (_, i) => i).filter((x) => !known.has(x));
  const kinds = (a: Form, b: Form) => { const double = g.some('"', a), quotes = g.some("'`", a); return [g.all(a, b).filter((x) => !double.includes(x) && !quotes.includes(x)), double, quotes]; };
  const runsOn = (past: number[], put: (f: Form) => Act[], close: Act[]) => past.flatMap((n) => [
    { from: 1, ends: 0, form: com }, { from: 2, ends: 2, form: str }, { from: 3, ends: 3, form: "t" as const },
  ].flatMap(({ from, ends, form }) => [1, 2, 3].map((c): Rule => ({ before: [from, ...new Array<number>(n).fill(4)], seq: [c], acts: c === ends ? close : put(form) }))));
  const putLate = (p: Form, f = p): Act[] => [[0, w.rules.helper(`late ${p} ${f}`, SWAP, () => [single([...g.move(after, p), ...g.move(afterEnd, f)])])]];
  w.rules.step(CONTEXT, [chain([marked], [g.all("p")], [], [[0, w.to("p", after)]]), chain([marked], [g.all("f")], [], [[0, w.to("f", afterEnd)]])]);
  w.rules.step(CONTEXT, [
    ...classRules(kinds("p", "f"), runsOn([0], put, close), { back: mine }),
    ...classRules(kinds(after, afterEnd), runsOn(Array.from({ length: 60 }, (_, i) => i + 1), putLate, [[0, w.to(after, "f")]]), { back: [...mine, marked] }),
    chain([], [g.some("/", after)], [quote("/*")], putLate(com)), chain([], [g.some("#", after)], [quote(SPACE)], putLate(com)), chain([], [late], [], putLate("p", "f")),
    chain([w.wordAnyForm], [quote("'")]), chain([], [quote('"')], [], put(str)), chain([], [quote("'`")], [], put("t")),
    chain([quote(":")], [quote("/")]), chain([], [quote("/")], [quote("/*")], put(com)), chain([], [quote("#")], [quote(SPACE)], put(com)),
  ]);
  w.rules.step(SWAP, [single([...g.move("t", str), ...[..."\"'`"].map((c): [number, number] => [g.at(c, "f"), g.at(c, str)])])]);
  w.list(KEYWORDS, [{ map: g.move("t", kw) }], { exact: true, leave: ["let's"] });
  w.rules.step(CONTEXT, [chain([[...w.wordAnyForm, ...g.some("_", "p")]], [w.live(DIGITS)], [], []), chain([], [w.live(DIGITS)], [], put(num))]);
  w.rules.step(CONTEXT, [chain([g.some(w.info.word + ".", num)], [w.live(w.info.word)], [], put(num)), chain([g.some(DIGITS, num)], [quote(".")], [w.live(DIGITS)], put(num))]);
  const at = (f: typeof str) => g.some(w.info.word + "_", f);
  w.rules.step(BACKWARDS, [backwards(word.map((x) => { const n = w.info.blocks, i = x >= n.f && x < n.f + g.count ? x - n.f : x - n.p; return [x, n[fn] + i]; }), [[...quote("("), ...at(fn)]])]);
  // A digit with a comma is a shape of its own. The digit after it says which color it gets.
  w.rules.step(CONTEXT, ([[str, "d0"], [com, "d1"], [num, "d2"]] as const).map(([f, spare]) => chain([], [Array.from(DIGITS, (_, i) => w.info.digits.dc + i)], [g.some(DIGITS, f)], [[0, w.commas(f, spare)]])));
}
