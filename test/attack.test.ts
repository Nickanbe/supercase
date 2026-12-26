import { describe, expect, test } from "vitest";
import { buildFont } from "../src/engine/build";
import { DEFAULTS } from "../src/parts/index";
import * as lists from "../src/parts/lists/secrets";
import { loadBase, read, shaper } from "./shape";
import { typist } from "./typist";

// Made-up passwords behind every kind of label. The security audits found gaps one layout at a time, and this looks for the next ones.
// The same numbers come out every time, so a failure here is a real change. To try other passwords: SEED=5 LINES_EACH=60000 npx vitest run attack
const SEED = Number(process.env.SEED ?? 1), LINES = Number(process.env.LINES_EACH ?? 6000);
let r = SEED * 7919;
const rnd = (n: number) => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };
const pick = <T>(list: readonly T[] | T[]): T => list[rnd(list.length)], junk = (set: string, n: number) => Array.from({ length: n }, () => set[rnd(set.length)]).join("");

const abc = "abcdefghijklmnopqrstuvwxyz", easy = `${abc}${abc.toUpperCase()}0123456789!@#$%^&*-_=+.,?/`, any = `${easy}(){}[];:|<>~\\`;
const words = "correct horse battery staple hunter dragon monkey sunshine letmein summer winter coffee string value default wrong object number enter field text please choose return user data".split(" ");
const phrase = "abandon ability able about above absent object number enter field text wrong must that can use will please choose return empty only strong wonder wind wave zoo".split(" ");
const passwords = [
  () => junk(any, 6 + rnd(18)), () => junk(easy, 6 + rnd(18)), () => pick(words) + pick(["", "-", "_", ".", "!", "@", ",", ";", "("]) + rnd(10000), () => Array.from({ length: 2 + rnd(3) }, () => pick(words)).join(pick([..."-._,/:"])),
  () => pick([..."!@#$%^&*(-_=+[{;:,.<>/?|~"]) + junk(easy, 5 + rnd(10)), () => junk(abc, 3 + rnd(12)),
];
const labels = ["password: ", "Password:", "password=", "password = ", "DB_PASSWORD=", "api_key: ", "apiKey: ", "client_secret=", "DB_PASSWORD_PROD=", "passcode: ", "my password is ", "pw: ", "Access Key: ", "export AWS_SECRET_ACCESS_KEY=", "db_password_prod: ", "access_token="];
const logins = ["curl -u nick:", "curl --user admin:", "curl -s -u nick@example.com:", "curl -u 4155550132:"];
const phrases = ["seed phrase: ", "passphrase: ", "Recovery phrase = ", "mnemonic: ", "my seed phrase is ", "SEED_PHRASE="];
// What follows these is only hidden when it has a digit or a sign in it.
const weak = ["secret: ", "token: ", "pass: ", "PIN: ", "OTP:  ", "the password for prod is ", "the PIN for the door is: ", "your code is ", "| PIN | ", "passwords: ", "security code = "];
const names = [...lists.NOT_VALUES, ...lists.SIZES.map((s) => s.replaceAll("#", "4"))], glue = [..."_-!@#$%^&*.,:;/+=~?|(["], whole = [...lists.CODE_WHOLE, ...lists.TYPES, "null"].filter((x) => !x.includes(" "));
const gaps = [" ", "  ", ", ", ",", ",  ", " - ", "; ", " | ", "\", \"", "' '", ". "];

const readable = new Set([lists.NOTHING, lists.TYPES, lists.TYPES_SEED, lists.TYPES_QUOTED, lists.SMALL_WORDS, lists.SMALL_IF_MORE, lists.AFTER_IS].flat());
/** What the README says stays readable: a word from a short list, a few signs and nothing else, what could be a name in code (${A_NAME}, $pw, <name>), and "password==x". */
const known = (label: string, v: string) => readable.has(v.toLowerCase()) || !/[A-Za-z0-9@#$%^&*_~+=\\]/.test(v) || /^([$%#]?\{|[$%\\]\(|[$@][a-z]*(pw|pass)|<[a-z ]+>$)/i.test(v) || (/[a-z][=:]$/.test(label) && /^[=>:]/.test(v)) || (/-u|--user/.test(label) && /^\$[A-Z0-9_]+$/.test(v));

/** A label, a password and what comes after it. Everything in the password has to be hidden, except for spaces. */
type Made = [label: string, value: string, after: string] | undefined;
const kinds: Record<string, () => Made> = {
  "a password": () => { const label = pick([...labels, ...logins]), v = pick(passwords)(); return known(label, v) ? undefined : [label, v, pick(["", " ok", " and more", " # note"])]; },
  "in quotes": () => { const quote = pick(["\"", "'", "`"]), label = pick(labels), v = pick(passwords)().replaceAll("\\", "x"); return known(label, v) ? undefined : [label + quote, v.replaceAll(quote, "x"), quote]; },
  "in quotes, and it starts with a space or a sign": () => {
    const quote = pick(["\"", "'", "`"]), v = pick([" ", "  ", "?", ".", ")", ", ", "!", "} ", ">", "]"]) + Array.from({ length: 1 + rnd(4) }, () => pick(words)).join(pick([" ", "-", ", "]));
    return [pick([...labels, ...phrases]) + quote, v, pick([quote, ""])];
  },
  "curl with quotes": () => { const quote = pick(["\"", "'"]), v = pick(passwords)().replaceAll("\\", "x").replaceAll(quote, "x"); return known("-u nick:", v) ? undefined : [pick(["curl -u ", "curl -s --user "]) + quote + pick(["nick:", "nick@example.com:", "ACME\\nick:"]), v, quote + " https://example.com"]; },
  "in a web address": () => { const v = pick(passwords)().replace(/[/"'`\\]/g, "x"); return [pick(["https://nick:", "postgres://db.user:", "redis://:"]), v, "@example.com:5432/x"]; },
  "a phrase": () => { const list = Array.from({ length: 3 + rnd(20) }, () => pick(phrase)); return [pick(phrases), list.join(pick(gaps)), ""]; },
  "a phrase with a number before each word": () => { const dot = pick(["", ".", ")", ":"]); return [pick(phrases), Array.from({ length: 12 }, (_, i) => `${i + 1}${dot} ${pick([...phrase, "word", "symbol", "letter", "digital", "charge"])}`).join(pick([" ", ", ", "  "])), ""]; },
  "a phrase after its length": () => [pick(phrases), `12 words${pick([": ", " - ", ", ", ":"])}${Array.from({ length: 12 }, () => pick(phrase)).join(" ")}`, ""],
  "a phrase as a list": () => { const quote = pick(["\"", "'"]); return [`"mnemonic": [${quote}`, Array.from({ length: 12 }, () => pick(phrase)).join(quote + pick([", ", ","]) + quote), `${quote}]`]; },
  "after a weak label": () => { const v = `${junk(abc, rnd(9))}${pick([..."0123456789@#$%^&*"])}${junk(easy, 4 + rnd(12))}`; return known("", v) ? undefined : [pick(weak), v, pick(["", " ok"])]; },
  "starts like something else": () => [pick([...weak, ...labels, ...logins]), pick(names) + pick(glue) + pick([junk(easy, 3 + rnd(9)), pick(words) + rnd(100)]), pick(["", " ok"])],
  "starts like code": () => [pick(labels), pick(whole) + pick([pick(words), junk(easy, 5), `${pick(["_", "-", "!", "@", "#", "&", "="])}${pick(words)}`]), pick(["", " ok"])],
};

describe.each(["sans", "mono"] as const)("made-up passwords, %s", (kind) => {
  const base = loadBase(kind), files = [["secrets"], DEFAULTS].map((parts) => buildFont(base, { parts: parts.map((id) => ({ id })) })), fonts = files.map((f) => shaper(f, base.info)), { fresh, edit, same } = typist(files[1]);
  test.each(Object.keys(kinds))("%s", { timeout: 60_000 }, (name) => {
    r = SEED * 7919 + name.length;
    const seen: string[] = [], lines = Math.ceil(LINES / 6);
    let counted = 0;
    for (let i = 0; i < lines; i++) {
      const made = kinds[name]();
      if (!made) continue;
      counted++;
      const [label, value, after] = made, line = label + value + after, look = fonts[i % 8 ? 0 : 1](line), hidden = new Set(look.filter((g) => g.as === "hide").map((g) => g.at));
      for (let at = label.length; at < label.length + value.length; at++) if (!hidden.has(at) && line[at] !== " ") { seen.push(`${line}   →   ${read(look)}`); break; }
      if (i % 40 || line.length > 120) continue;
      let typed = fresh("");
      for (let n = 1; n <= line.length; n++) typed = edit(typed, line.slice(0, n)); // browsers only look again at the words next to a new letter
      if (!same(typed, fresh(line))) seen.push(`${line}   →   looks different when it is typed`);
    }
    expect(counted).toBeGreaterThan(lines * 0.7);
    expect(seen).toEqual([]);
  });
});

// Two parts often want the same letters. Whatever one of them hides by itself has to stay hidden when the other one is on as well.
test.each(["sans", "mono"] as const)("switching on another part that hides never uncovers a letter, %s", { timeout: 60_000 }, (kind) => {
  r = SEED * 104729;
  const base = loadBase(kind), some = "project falcon orchard green summer launch red car park nick example com call 415 555 0132 hunter2222 is".split(" "), seen: string[] = [];
  const bits = [
    ...some, "nick@example.com", "alex.falcon@example.co.uk", "415 555 0132", "(415) 555-0132", "+44 20 7946 0958", "+1 415 555 0132 x12", "4111 1111 1111 1111", "ssn 123-45-6789", "SSN: 123456789", "192.168.0.12", "password:", "password: hunter2222", "OTP:", "PIN is",
    "my password is", "https://nick:hunter2222@example.com/x", "holy shit", "fuck", "sk-ant-" + "abcdEFGH1234567890", "token: abc123", "passphrase:", "password: \"", "the password for", "curl -u nick:123456", "o'brien@example.com", "nick%40example.com",
  ];
  const looks = ["blur", "bar"] as const, parts = [["secrets", "private"], ["private", "own"], ["secrets", "own"], ["cuss", "own"], ["secrets", "private", "cuss", "own"]];
  for (let i = 0; i < Math.ceil(LINES / 150); i++) {
    const words = Array.from({ length: 1 + rnd(5) }, () => Array.from({ length: 1 + rnd(3) }, () => pick(some)).join(pick([" ", " ", "-", "@", "."])) + pick(["", "", "*"])), chosen = pick(parts).map((id) => ({ id, look: pick(looks) }));
    const draw = (list: typeof chosen) => { const s = shaper(buildFont(base, { parts: list, words }), base.info); return (line: string) => new Set(s(line).filter((g) => g.as === "hide" || g.as === "blur").map((g) => g.at)); };
    const all = draw(chosen), alone = chosen.map((p) => draw([p]));
    for (let k = 0; k < 40; k++) {
      const line = Array.from({ length: 1 + rnd(6) }, () => pick(bits)).join(pick([" ", " ", ", ", ""])), together = all(line);
      alone.forEach((one, n) => { const lost = [...one(line)].filter((at) => !together.has(at) && line[at] !== " "); if (lost.length) seen.push(`${line}   →   ${[...line].map((c, at) => (together.has(at) ? "▒" : c)).join("")}   (${chosen[n].id} alone hides ${lost.map((at) => line[at]).join("")}; ${chosen.map((p) => `${p.id} ${p.look}`).join(", ")}; ${JSON.stringify(words)})`); });
    }
  }
  expect(seen).toEqual([]);
});
