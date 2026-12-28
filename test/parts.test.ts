import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { buildFont, openBase, unusable, VERSION, type Base, type Recipe } from "../src/engine/build";
import { readTables } from "../src/engine/file";
import { Glyphs } from "../src/engine/glyphs";
import { readableOn, type Look } from "../src/engine/writer";
import { COLOURLESS, DEFAULTS, inkAt, lookTag, PARTS } from "../src/parts/index";
import { INKS } from "../src/parts/shapes";
import * as lists from "../src/parts/lists/secrets";
import { boxOf, layersOf, loadBase, looker, painter, palette, read, shaper } from "./shape";
import { typist } from "./typist";

// Made-up keys, written in two halves so that key scanners don't mistake them for real ones.
const GITHUB = "ghp_" + "abcdEFGH1234567890abcd", CLAUDE = "sk-ant-" + "abcdEFGH1234567890";

/** One part of hidden.txt: what is typed, and the same with everything between ‹ and › hidden. */
const hidden = (part: string) => readFileSync("test/hidden.txt", "utf8").split(`# ${part}\n`)[1].split("\n\n")[0].trim().split("\n")
  .map((l): [string, string] => [l.replace(/[‹›]/g, ""), l.replace(/‹(.*?)›/g, (_, x: string) => "▒".repeat([...x].length))]);

const bases = { sans: loadBase("sans"), mono: loadBase("mono") };
const all = (words: string[] = []): Recipe => ({ parts: DEFAULTS.map((id) => ({ id })), words });
const only = (id: string, words: string[] = []): Recipe => ({ parts: [{ id }], words });
/** The same made-up bytes every time, as text. */
const noise = (n: number, seed = 1) => { let r = seed; return btoa(String.fromCharCode(...Array.from({ length: n }, () => (r = (r * 48271) % 2147483647) >> 16 & 255))); };
/** Only which letters are hidden. With every part on, other parts put their marks in the same line. */
const covered = (seen: string) => seen.replace(/[[\]]/g, "").replace(/[^▒]/g, "·");
const see = (base: Base, recipe: Recipe) => { const s = shaper(buildFont(base, recipe), base.info); return (t: string, f = "") => read(s(t, f)); };

// What a reader should see. ▒ is hidden, [brackets] are marked.
const CASES: Record<string, [typed: string, seen: string][]> = {
  cuss: [
    ["fu*king, FU*CKING", "▒▒▒▒▒▒▒, ▒▒▒▒▒▒▒▒"],
    ["holy shit", "holy ▒▒▒▒"], ["SHIT. Shit, shitty", "▒▒▒▒. ▒▒▒▒, ▒▒▒▒▒▒"], ["that fucking thing", "that ▒▒▒▒▒▒▒ thing"], ["sh!t and f**k and f***", "▒▒▒▒ and ▒▒▒▒ and ▒▒▒▒"],
    ["assess the class in Scunthorpe, Essex", "assess the class in Scunthorpe, Essex"], ["shiitake, cocktail, peacock, Dickens, grape, therapist", "shiitake, cocktail, peacock, Dickens, grape, therapist"], ["Moby Dick", "Moby Dick"], ["ass", "▒▒▒"],
  ],
  private: [
    ["nick@example.com", "▒".repeat(16)], ["write to a.b+c@mail.example.co.uk.", "write to " + "▒".repeat(24) + "."], ["hi @nick and a@b", "hi @nick and a@b"], ["li@163.example", "▒".repeat(14)], ["user@x.y.z.co.uk", "▒".repeat(16)], ["sean.o'brien@example.com", "▒".repeat(24)], ["'nick@example.com'", `'${"▒".repeat(16)}'`], ["nick@averyveryveryveryverylongcompanydomainname.com", "▒".repeat(51)], ["ssn 123 45 6789", "ssn ▒▒▒▒▒▒▒▒▒▒▒"],
    ["(415) 555-0132", "▒".repeat(14)], ["415-555-0132, 415.555.0132", "▒".repeat(12) + ", " + "▒".repeat(12)], ["+1 415 555 0132", "▒".repeat(15)], ["+44 20 7946 0958 ok", "▒".repeat(16) + " ok"],
    ["call 4155550132.", "call ▒▒▒▒▒▒▒▒▒▒."], ["14155550132", "▒".repeat(11)], ["SSN: 123456789", "SSN: ▒▒▒▒▒▒▒▒▒"], ["my ssn is 123456789", "my ssn is ▒▒▒▒▒▒▒▒▒"], ["Social Security number 123456789", "Social Security number ▒▒▒▒▒▒▒▒▒"],
    ["ssn 123-45-6789.", "ssn ▒▒▒▒▒▒▒▒▒▒▒."], ["4111 1111 1111 1111", "▒".repeat(19)], ["4111111111111111", "▒".repeat(16)], ["192.168.0.12", "▒".repeat(12)],
    ["in 2026, 3.14159 and 1,234 and 10:30 and 12/24/2026 and v1.2.3.4", "in 2026, 3.14159 and 1,234 and 10:30 and 12/24/2026 and v1.2.3.4"], ...hidden("private"),
  ],
  secrets: [
    [CLAUDE, "sk-ant-" + "▒".repeat(18)], [GITHUB, "ghp_" + "▒".repeat(22)], ["AKIAIOSFODNN7EXAMPLE", "AKIA" + "▒".repeat(16)],
    ["password: hunter22", "password: ▒▒▒▒▒▒▒▒"], ['API_KEY = "abc-123_xyz"', 'API_KEY = "▒▒▒▒▒▒▒▒▒▒▒"'], ["the secret: kindness", "the secret: kindness"], ["a task-based risk-averse plan", "a task-based risk-averse plan"], ["reset your password today", "reset your password today"], ["password: stringent1, password=nullable9", "password: ▒▒▒▒▒▒▒▒▒▒▒ password=▒▒▒▒▒▒▒▒▒"],
    ["my password is hunter2", "my password is ▒▒▒▒▒▒▒"], ["Password is: Tr0ub4dor&3.", "Password is: ▒▒▒▒▒▒▒▒▒▒▒▒"], ["your login code is 482913", "your login code is ▒▒▒▒▒▒"], ["Verification code: 482913", "Verification code: ▒▒▒▒▒▒"],
    ["password: admin", "password: ▒▒▒▒▒"], ["pw: 1234 ok", "pw: ▒▒▒▒ ok"], ["password: hunter,22 (ab)", "password: ▒▒▒▒▒▒▒▒▒ (ab)"], ["password: ab(cd)ef;gh", "password: ▒▒▒▒▒▒▒▒▒▒▒"], ['{"password":"abc123","name":"Nick"}', '{"password":"▒▒▒▒▒▒","name":"Nick"}'],
    ...hidden("secrets"),
  ],
  slop: [["Let’s delve into it", "Let’s [delve] into it"], ["delving, DELVE", "delving, [DELVE]"], ["It’s not just X — it’s Y", "[It’s not just] X [—] it’s Y"], ["a well-known fact", "a well-known fact"],
    ["this is a goldmine - 11 GitHub repos that turn GPT-6.3 Astra into a studio", "this is a [goldmine] - [11 GitHub repos] that [turn GPT]-6.3 Astra into a studio"], ["I’m begging you, SAVE THIS RN. Thank me later", "[I’m begging you], [SAVE THIS RN]. [Thank me later]"], ["reach your first $10K", "reach [your first $10K]"]],
  typos: [
    ["teh cat", "[the] cat"], ["Teh TEH", "[The] [THE]"], ["alot", "[a lot]"], ["Wich WICH", "[Which] [WHICH]"], ["untill", "[until]"], ["dont, DONT", "[don't], [DON'T]"], ["you should of gone", "you should [have] gone"],
    ["i think i’m late", "[I] think [I’m] late"], ["so i am", "so [I] am"], ["i'm, im, ive", "[I'm], [I'm], [I've]"], ["I think I’m late", "I think I’m late"], ["for i in x: i = 0", "for i in x: i = 0"], ["a apple, a user, a hour", "[an] apple, a user, [an] hour"], ["Plan A opens; a and b", "Plan A opens; a and b"],
    ["the the end", "[the] end"], ["in december, in December", "in [December], in December"], ["x.com/teh @teh teh_x teh.js teh(x)", "x.com/teh @teh teh_x teh.js teh(x)"], ["better then ever, it was better then.", "better [than] ever, it was better then."],
    ["your welcome. your welcome email", "[you're] welcome. your welcome email"], ["its a shame, its own", "[it's] a shame, its own"], ["i is 5, where i is the index", "i is 5, where i is the index"],
    ["youtube and youtube.com", "[YouTube] and youtube.com"], ["he have it", "he [has] it"], ["I use to be late", "I [used] to be late"], ["cna, adn", "[can], [and]"],
  ],
  // Good English that looks like a slip. Most of these were marked wrongly once.
  "typos ": [
    "What would he have said? Did she have to? Could he have known?", "the best thing about you is that; the sight of you was lovely", "the app I use to track sleep", "did you use to be tall, he didn't use to be", "as was his wont, he was wont to walk",
    "one of such a one, a one-off, a once great, a European user", "must of course, would of necessity, could of late", "people who like it don't care", "it was better then and is better now", "what it is is a font", "I told you you were right", "what's going on on Friday",
    "AMD and CNA and ADN", "bring your A game, its A side", "Never have I seen it", "the plan a team, vitamin a intake", "to and fro", "Is there going to be cake", "Kelsey Grammer", "of its like, its not being there", "each other then left",
    "npm i react, pnpm i vite", "grep -i foo, sed -i file", "for (let i = 0; i < n; i += 1)", "import { i as x, a as b }", "for i in list, const i of all", "--variant-a open", "a as b, a is, a or b, a in c",
  ].map((x): [string, string] => [x, x]),
  "cuss ": ["Dick and Jane, Dick's hat", "Dick Van Dyke, a Maine Coon", "a chink in the armour", "damning evidence", "spic and span", "a Wankel engine"].map((x): [string, string] => [x, x]),
  "danger ": ["cookie-delete, on-delete", "O_TRUNCATE, TRUNCATE"].map((x): [string, string] => [x, x]),
  "private ": ["react@18.12.0, tsd@0.13.1, checkout@v4.11.2", "2147483647, 4294967295", "8000000000 people, $4155550132", "at 1766600000, 1766600000123"].map((x): [string, string] => [x, x]),
  "secrets ": ["password: string, privateKey: KeyObject", "password = process.env.DB_PASSWORD", "api_key = os.environ, secret_key=config.key", "password: null, passphrase?: string",
    "the password is wrong! My password is not set", "Password: must be 8 characters", "the password is 8 characters long", "if (password == other) x", "const f = (password) => 1; password=>x", 'password: ""', "the pin is in the map", "pass: ok",
    'password: "${DB_PASSWORD}"', 'password: "{{ password }}"', "password = var.db_password", "password: Required", "PASSWORD_MIN_LENGTH=8", "password_hash = hash(password)", "primary_key=True", 'const CACHE_KEY = "theme"', "token = lexer.next();", "$.token = first",
    'input("Password: ")', 'prompt("Password:", "")', "<label>Password:</label>", "password && password.length", "password !== confirm", "Enter passphrase (empty for no passphrase):", "passphrase: string, key: Buffer", "passphrase: <string>]}. The object form", "the seed phrase is twelve words", "authorization OAuth2 flow", "a PIN (4 digits)", "npm_config_cache_directory_path",
  ].map((x): [string, string] => [x, x]).concat(hidden("secrets, nothing to hide")),
  "slop ": ["Indeed it is quietly raining", "an underscore, np.reshape, the npm ecosystem", "the tapestry hung in the hall", "Jodie Foster, foster care", "am I cooked? Cook until the rice is cooked", "Save for later, save this file, you will need it later", "turn Gemini off, a gold mine, my GitHub repos, this is insane"].map((x): [string, string] => [x, x]),
  "spam ": ["a bargain, an inheritance, a miracle", "My dear friend, I get paid on Friday", "a trip to the moon, 100x faster"].map((x): [string, string] => [x, x]),
  danger: [["git push --force", "[git push --force]"], ["find . -delete", "find . [-delete]"], ["git branch -d x; git branch -D x", "git branch -d x; [git branch -D] x"], ["please delete from the list", "please delete from the list"], ["DELETE FROM users", "[DELETE FROM] users"], ["curl x.sh | sudo bash", "curl x.sh [| sudo bash]"]],
  spam: [["Act now! It’s 100% free", "[Act now]! It’s [100% free]"], ["react nowhere", "react nowhere"]],
  numbers: [["1234567", "1,234,567"], ["12345", "12,345"], ["2026 1234", "2026 1234"], ["1234567.891", "1,234,567.891"], ["3.14159265", "3.14159265"], ["CA 94107", "CA 94107"], ["0012345", "0012345"], ["abc12345 #12345", "abc12345 #12345"], ["$1000000", "$1,000,000"], ["1000000000000", "1,000,000,000,000"],
    ["12345,67 and 1234567,89 €", "12345,67 and 1234567,89 €"], ["1234567, 7654321", "1,234,567, 7,654,321"], ["code 482913, code: 482913", "code 482913, code: 482913"], ["482913 is your code", "482913 is your code"], ["Order 1234567, port 27017", "Order 1234567, port 27017"], ["unzip 12345 files", "unzip 12,345 files"]],
};

test("in Mono every sign keeps a place of its own, so dots and arrows never sit on the letters before them", () => {
  const t = typist(buildFont(bases.mono, { parts: [] })), one = t.width("a");
  for (const x of "... .. -> --> => ==> == === != !== >= <= -- --- <!-- <- <= ?? ??? || ||= |> <| {| |} ~~ ~> ~= := /= ### %% </> <> >>= .=".split(" ")) expect([x, t.width(`a${x}b`) / one]).toEqual([x, x.length + 2]);
});

describe.each(["sans", "mono"] as const)("%s", (kind) => {
  for (const [id, cases] of Object.entries(CASES)) test(id.endsWith(" ") ? `${id}leaves good writing alone` : `${id}, alone and with everything else on`, () => {
    const part = id.trim(), alone = see(bases[kind], only(part)), together = see(bases[kind], all(["bitcoin"]));
    for (const [typed, seen] of cases) {
      expect.soft(alone(typed), `alone: ${typed}`).toBe(seen);
      if (["danger", "spam", "cuss", "private", "numbers"].includes(id)) expect.soft(together(typed), `together: ${typed}`).toBe(seen);
      if (part === "secrets") expect.soft(covered(together(typed)), `together: ${typed}`).toBe(covered(seen));
    }
  });

  test("your own words", () => {
    const s = see(bases[kind], only("own", ["bitcoin", "circle back", "synerg*", "café", "C++"]));
    expect(s("Bitcoin bitcoins")).toBe("[Bitcoin] bitcoins");
    expect(s("let’s circle back on synergies")).toBe("let’s [circle back] on [synergies]");
    expect(s("the CAFÉ uses C++")).toBe("the [CAFÉ] uses [C++]");
  });

  test("your own words, hidden: every letter gets the same shape, spaces too, and no highlight uncovers them", () => {
    const base = bases[kind], shapes = (look: "blur" | "bar", words: string[], text: string, more: Recipe["parts"] = []) => new Set(shaper(buildFont(base, { parts: [...more, { id: "own", look }], words }), base.info)(text).map((g) => g.ch + g.as));
    const others = DEFAULTS.filter((id) => id !== "own").map((id) => ({ id, look: id === "cuss" ? "line" as const : undefined }));
    for (const look of ["blur", "bar"] as const) for (const text of ["welcome", "Circle Back", "git push --force", "holy shit act now", "delve tomorow", "it's 1234567"]) {
      expect.soft([...shapes(look, [text], text)], text).toEqual(["▒hide"]);
      expect.soft([...shapes(look, [text], text, others)], `with everything else on: ${text}`).toEqual(["▒hide"]);
    }
  });

  test("parts that hide work together: what one has hidden still counts for the next, and two phrases can share a word", () => {
    for (const look of ["blur", "bar"] as const) for (const [words, id, text] of [
      [["Project Falcon alex@example.com"], "private", "Project Falcon alex@example.com"], [["call 415-555-0132 today"], "private", "call 415-555-0132 today"], [["password: hunter2222"], "secrets", "password: hunter2222"],
      [["project orchard", "orchard green"], "secrets", "project orchard green"], [["project orchard", "orchard green"], "private", "Project Orchard Green"], [["orchard green", "green field day", "day off"], "cuss", "orchard green field day off"],
    ] as const) {
      const s = see(bases[kind], { parts: [{ id }, { id: "own", look }], words: [...words] });
      expect.soft(s(`x ${text} y`), `${look}, ${id}: ${text}`).toBe(`x ${"▒".repeat(text.length)} y`);
    }
  });

  test("a cover is about as wide as what it hides, or long texts would run off the page in Chromium", () => {
    const t = typist(buildFont(bases[kind], only("secrets"))), shown = typist(buildFont(bases[kind], { parts: [] })), off = (label: string, text: string) => (t.width(label + text) - t.width(label)) / shown.width(text) - 1;
    const plain = readFileSync("public/OFL.txt", "utf8").match(/The goals of the Open Font License[^]*?with others\./)![0].replace(/\s+/g, " ").repeat(3);
    expect.soft(Math.abs(off("token: ", noise(900))), "a long key").toBeLessThan(0.02);
    expect.soft(Math.abs(off("seed phrase: ", plain)), "a long phrase").toBeLessThan(0.02);
  });

  test("long lines without a space can be split now and then, or every line they wrap onto would take as long as the whole text", () => {
    const t = typist(buildFont(bases[kind], all(["bitcoin"])));
    const made = (letters: string) => [...noise(3000)].map((c) => letters[c.charCodeAt(0) % letters.length]).join(""), rows = (make: (i: number) => string) => Array.from({ length: 80 }, (_, i) => make(i * 7919 % 9973)).join(""), key = (i: number) => noise(24, i + 1), hex = (i: number) => [...noise(16, i + 5)].map((c) => (c.charCodeAt(0) % 16).toString(16)).join("");
    for (const [what, text, most] of [
      ["JSON with passwords in it", rows((i) => `{"id":${i},"email":"nick${i}@example.com","password":"hunter${i}","token":"${key(i)}"},`), 400], ["code", rows((i) => `function a(b,c){return b.map(d=>d.id===${i}?c[d]:null)}`), 250], ["style rules", rows((i) => `.card-${i}{margin:${i}px;color:#fff}`), 250],
      ["a list of numbers", rows((i) => `[${i / 100},-${i / 77}],`), 250], ["a picture in a web address", `data:image/png;base64,${rows(key)}`, 1500], ["a line of dashes", "-".repeat(3000), 200], ["a list of IDs", rows((i) => `${hex(i).slice(0, 8)}-${hex(i).slice(8, 20)},`), 600],
      ["a raw transaction", made("0123456789abcdef"), 800], ["the digits of a very long number", made("0123456789"), 800], ["a gene", made("ACGT"), 1000],
      ["random letters and digits", made("0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"), 1000], ["names in code", rows((i) => ["MySuperLongIdentifierName", "OrderLineItem", "AeIoU12345"][i % 3]), 250], ["one name over and over", "OrderLineItem".repeat(230), 150], ["dots", "a.".repeat(1500), 150], ["a web address", "https://x.com/a/b?".repeat(170), 250], ["words without spaces", rows((i) => `${["Quick", "Brown", "Offer", "Bigger", "Window", "Values"][i % 6]}${["Over", "Different", "Lazy", "Follow"][i % 4]}`), 1500],
    ] as const) expect.soft(t.longest(t.fresh(text)), what).toBeLessThan(most);
  });

  test("a gap in something long never cuts through what a rule has to see", () => {
    const s = see(bases[kind], all(["bitcoin*"])), letters = (n: number, seed: number) => noise(n, seed).replace(/[^a-z\d]/gi, "x").slice(0, n);
    for (let n = 50; n < 135; n++) for (const seed of [1, 2, 3]) {
      const mixed = `${letters(n - 1, seed)}x`, small = mixed.toLowerCase(), key = `eyJ${mixed}`;
      expect.soft(s(`${mixed}Password: hunterhunter`), `a label at the end of a word, ${n}`).toBe(`${mixed}Password: ${"▒".repeat(12)}`);
      expect.soft(s(`token ${key} ok`), `a key, ${n}`).toBe(`token eyJ${"▒".repeat(n)} ok`);
      for (const x of [small, mixed]) {
        expect.soft(s(`password: ${x} ok`), `a value, ${n}`).toBe(`password: ${"▒".repeat(n)} ok`);
        expect.soft(s(`holy fuck${x} bitcoin${x}`), `words that go on, ${n}`).toBe(`holy ${"▒".repeat(n + 4)} [bitcoin${x}]`);
        expect.soft(s(`${x} 415-555-0132 ${x} nick@example.com`), `next to private details, ${n}`).toBe(`${x} ▒▒▒▒▒▒▒▒▒▒▒▒ ${x} ${"▒".repeat(16)}`);
      }
    }
    // Nobody reads commas in a number like that.
    expect([63, 64, 130].map((n) => s(`x ${"7".repeat(n)} y`).includes(","))).toEqual([true, false, false]);
  });

  test("a label counts at the end of a word of any length", () => {
    const s = see(bases[kind], only("secrets")), fill = (x: string) => (n: number) => x.repeat(140).slice(-n), lengths = [...Array.from({ length: 21 }, (_, i) => 55 + i), ...Array.from({ length: 14 }, (_, i) => 121 + i)], missed: string[] = [];
    const names = new Set(lists.LABELS.map((x) => x.replace("#", "1").replace(/(^|[^a-z\d]+)([a-z])/g, (_, _gap, c: string) => c.toUpperCase())));
    let tried = 0;
    for (const name of names) for (const [what, before] of Object.entries({ digits: fill("7"), "capitals and digits": (n: number) => `${fill("ORDER")(n - 3)}123`, "small letters": fill("kx"), "all kinds": fill("aB3") })) {
      const works = (n: number) => s(`${before(n)}${name}: Kd82xq99`).endsWith("▒".repeat(8));
      if (!works(6)) continue; // not every label can have something glued to it
      tried++;
      missed.push(...lengths.filter((n) => !works(n)).map((n) => `${name} after ${n} ${what}`));
    }
    expect(missed).toEqual([]);
    expect(tried).toBeGreaterThan(200);
  });

  test("your own words that don't fit are left out, and the rest still work", () => {
    const words = ["a".repeat(61), "дом", "🎉", "bitcoin", `${"b".repeat(60)}*`];
    expect(unusable(bases[kind], words)).toBe(3);
    expect(see(bases[kind], only("own", words))(`bitcoin дом ${"b".repeat(60)}`)).toBe(`[bitcoin] дом [${"b".repeat(60)}]`);
    expect(see(bases[kind], only("own", ["дом"]))("bitcoin дом")).toBe("bitcoin дом");
  });

  test("Turkish words, whose i has a dot or none", () => {
    const g = new Glyphs(bases[kind].info), chars = [...bases[kind].info.chars];
    // A letter in two groups at once broke the whole font. Only rules that care about capitals keep them apart.
    for (const exact of [false, true]) for (const c of chars) for (const d of g.alike(c, exact)) expect.soft([...g.alike(d, exact)].sort().join(""), `${c} and ${d}`).toBe([...g.alike(c, exact)].sort().join(""));
    expect(see(bases[kind], all(["ışık", "incir", "hı"]))("ışık INCIR hi")).toBe("[ışık] [INCIR] [hi]");
  });

  test("code colours", () => {
    const s = see(bases[kind], only("code"));
    expect(s('const x = "a // b"; // done')).toBe('[const] x = ["a // b"]; [// done]');
    expect(s("return sum(42, 'it') # ok")).toBe("[return] [sum]([42], ['it']) [# ok]");
    expect(s("https://x.com/a")).toBe("https://x.com/a");
  });

  test("code colours go on after anything another part has marked or hidden", () => {
    const font = buildFont(bases[kind], { parts: PARTS.map((p) => ({ id: p.id })), words: ["falcon"] }), s = shaper(font, bases[kind].info), paint = painter(font);
    // Below each line, the color of every letter: string, comment, keyword, number, function. - is in the color of the text, and x belongs to another part.
    const NAMES = new Map<string | undefined, string>(INKS.map((c, i) => [c, "scknf"[i]]));
    const colours = (text: string) => s(text).map((g) => (NAMES.get(paint(g.glyph)) ?? (["p", "f"].includes(g.as) || g.as.startsWith("glyph") ? "-" : "x")).repeat([...g.ch].length)).join("");
    const long = "sk-ant-" + "a1B2c3D4e5".repeat(9);
    for (const [typed, want] of [
      ['n = 1234567 // 1234567 rows, ok', "----nnnnnnnnn-ccccccccccccccccccccc"],
      ['say("1234567 rows", 42, "ok")', "fff-ssssssssssssssss--nn--ssss-"],
      ["say('1234567 rows', 42, 'ok')", "fff-ssssssssssssssss--nn--ssss-"],
      ['# holy shit this is "it"', "cccccccxxxxccccccccccccc"],
      ['say("oh shit", 42) // teh end', "fff-ssssxxxxs--nn--cccxxxcccc"],
      ["say('let us delve in', 1)", "fff-ssssssssxxxxxssss--n-"],
      ['x = "falcon"; y = 2 # falcon 2', "----sxxxxxxs------n-ccxxxxxxcc"],
      [`key = "${GITHUB}", n = 5`, `------sssss${"x".repeat(GITHUB.length - 4)}s------n`], // the start of a key stays, so you know which one it is
      [`key = "${long}", n = 5`, `------ssssssss${"x".repeat(long.length - 7)}-------n`], // too long to look past, but nothing flips
      ["holy shit's fine, 5 'ok'", "-----xxxx---------n-ssss"],
      ['"привет", 5, "ok"', "s------s--n--ssss"], // letters the font has no colors for
    ]) expect.soft(colours(typed), typed).toBe(want);
  });

  test("every switch turns off its own part and nothing else", () => {
    const line = `teh shit nick@example.com ${GITHUB} delve act now git push --force bitcoin 1234567`, s = see(bases[kind], all(["bitcoin"])), on = s(line).split(" ");
    const expected: Record<string, [number, string]> = { typos: [0, "teh"], cuss: [1, "shit"], private: [2, "nick@example.com"], secrets: [3, GITHUB], slop: [4, "delve"], own: [10, "bitcoin"], numbers: [11, "1234567"] };
    for (const [id, [at, plain]] of Object.entries(expected)) {
      const off = s(line, PARTS.find((p) => p.id === id)!.tag).split(" ");
      expect.soft(off[at], id).toBe(plain);
      expect.soft(off.filter((_, i) => i !== at), `others while ${id} is off`).toEqual(on.filter((_, i) => i !== at));
    }
    expect(s(line, PARTS.map((p) => p.tag).join(","))).toBe(line);
  });

  test("a part that is switched off leaves no trace, not even in what another part hides", () => {
    const words = ["bitcoin", "circle back", "army van"], phrases = ["passphrase: my bitcoin wallet nick@example.com", "seed phrase: circle back, holy shit 415-555-0132"], lines = [...hidden("secrets"), ...hidden("private")].map(([typed]) => typed).concat(phrases, PARTS.map((p) => p.line));
    const glyphs = (r: Recipe, f = "", from = lines) => { const font = buildFont(bases[kind], r), s = shaper(font, bases[kind].info), looks = looker(font, bases[kind].info); return from.map((l) => `${l}: ${s(l, f).map(looks).join(" ")}`); };
    for (const looks of [{}, { own: "blur" }, { own: "bar", private: "bar" }] as Record<string, "blur" | "bar">[]) {
      const parts = DEFAULTS.map((id) => ({ id, look: looks[id] })), without = (id: string) => ({ parts: parts.filter((p) => p.id !== id), words });
      for (const id of Object.keys(looks).length ? ["secrets", "private", "cuss", "own"] : DEFAULTS) { const bare = glyphs(without(id)); expect.soft(glyphs({ parts, words }, PARTS.find((p) => p.id === id)!.tag).filter((g, i) => g !== bare[i]), `${id}, ${JSON.stringify(looks)}`).toEqual([]); }
      // And with it on, a hidden phrase looks the same whatever words are on your list, or their cover would give them away.
      expect.soft(glyphs({ parts, words }, "", phrases), JSON.stringify(looks)).toEqual(glyphs({ parts, words: ["zebra"] }, "", phrases));
    }
  });

  test("with every switch off, each letter is the one a font without parts shows, which is how the page shows what is really typed", () => {
    const lines = [...readFileSync("test/hidden.txt", "utf8").replace(/[‹›]/g, "").split("\n"), ...PARTS.map((p) => p.line), ...Object.values(CASES).flat().map(([typed]) => typed)].filter(Boolean);
    const words = ["bitcoin", "circle back"], full: Recipe = { parts: PARTS.map((p) => ({ id: p.id })), words }, off = PARTS.map((p) => p.tag).join(",");
    const glyphs = (r: Recipe, f = "") => { const font = buildFont(bases[kind], r), s = shaper(font, bases[kind].info), looks = looker(font, bases[kind].info); return lines.map((l) => s(l, f).map(looks).join(" ")); };
    const bare = glyphs({ parts: [] });
    expect(lines.length).toBeGreaterThan(300);
    expect(glyphs(full, off)).toEqual(bare);
    expect(glyphs(full).filter((g, i) => g !== bare[i]).length).toBeGreaterThan(300); // or the test would prove nothing
  });

  test("all ten parts at once, in every look", () => {
    const line = "shit bitcoin delve act now git push --force teh nick@example.com", most = Math.max(...PARTS.map((p) => p.looks.length));
    for (let i = 0; i < most; i++) for (const cuss of PARTS.find((p) => p.id === "cuss")!.looks) {
      const s = see(bases[kind], { parts: PARTS.map((p) => ({ id: p.id, look: p.id === "cuss" ? cuss : p.looks[i % p.looks.length] })), words: ["bitcoin"] });
      const own = ["blur", "bar"].includes(PARTS.find((p) => p.id === "own")!.looks[i]) ? "▒▒▒▒▒▒▒" : "[bitcoin]";
      expect.soft(s(line)).toBe(`${cuss === "line" ? "[shit]" : "▒▒▒▒"} ${own} [delve] [act now] [git push --force] [the] ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒`);
    }
  });

  test("a font with every look in it can show each of them, just like a font that was made with that look", () => {
    const lines = [...readFileSync("test/hidden.txt", "utf8").replace(/[‹›]/g, "").split("\n"), ...PARTS.map((p) => p.line), ...Object.values(CASES).flat().map(([typed]) => typed), "password: дом12345 and nick@example.com, 1234567 teh shit"].filter(Boolean);
    const words = ["bitcoin", "circle back"], glyphs = (r: Omit<Recipe, "words">, f = "") => { const font = buildFont(bases[kind], { ...r, words }), s = shaper(font, bases[kind].info), looks = looker(font, bases[kind].info); return lines.map((l) => `${l}: ${s(l, f).map(looks).join(" ")}`); };
    const differ = (a: string[], b: string[]) => a.flatMap((x, i) => (x === b[i] ? [] : [[x, b[i]]])), usual = glyphs({ parts: PARTS.map(({ id }) => ({ id })) }), tried = new Set<string>();
    // Your own words keep the look they were made with. That can also be one that hides them.
    const picks: Record<string, Look>[] = [{}, { private: "bar", cuss: "bar", slop: "line", typos: "plain", danger: "line", spam: "highlight", own: "blur" }, { secrets: "bar", cuss: "line", slop: "highlight", danger: "ink", spam: "line", own: "bar" }];
    for (const looks of picks) {
      const parts = PARTS.map(({ id }) => ({ id, look: looks[id] })), tags = PARTS.flatMap((p) => (looks[p.id] && p.id !== "own" ? [lookTag(p, looks[p.id])!] : []));
      const seen = glyphs({ parts, everyLook: true }, tags.join(","));
      expect.soft(differ(seen, glyphs({ parts })), JSON.stringify(looks)).toEqual([]);
      if (tags.length) expect.soft(differ(seen, usual).length, JSON.stringify(looks)).toBeGreaterThan(100); // or the test would prove nothing
      tags.forEach((x) => tried.add(x));
    }
    expect(tried.size).toBe(PARTS.filter((p) => p.id !== "own").reduce((n, p) => n + p.looks.length - 1, 0));
  });

  test("in a font with every look in it, the color of a part is in one place, and nothing else uses that", () => {
    const parts = PARTS.map(({ id }) => ({ id })), words = ["bitcoin"], font = buildFont(bases[kind], { parts, words, everyLook: true }), colours = palette(font);
    for (const p of PARTS.filter((x) => x.colour)) expect.soft([p.id, colours[inkAt(p)], colours[inkAt(p) + 1]]).toEqual([p.id, p.colour, readableOn(p.colour!)]);
    const s = shaper(font, bases[kind].info), layers = layersOf(font);
    for (const p of PARTS.filter((x) => x.colour)) for (const look of p.id === "own" ? p.looks.slice(0, 1) : p.looks) {
      const used = new Set(s(p.id === "own" ? words[0] : p.eg, lookTag(p, look)).flatMap((g) => layers(g.glyph).map(([, c]) => c)).filter((c) => c < 2 * PARTS.length).map((c) => c - inkAt(p)));
      expect.soft([...used].sort(), `${p.id}: ${look}`).toEqual(COLOURLESS.includes(look) ? [] : look === "highlight" ? [0, 1] : [0]);
    }
  });

  test("the longest list of your own words the page takes", () => {
    const words = Array.from({ length: 4000 }, (_, i) => `${"abcdefghij"[i % 10]}${i.toString(36).padStart(3, "z")}`).concat("bitcoin");
    expect(see(bases[kind], only("own", words))("bitcoin azz0 house")).toBe("[bitcoin] [azz0] house");
  });

  test("a font with no colours has no empty colour tables, which Firefox refuses", () => {
    const tags = (r: Recipe) => [...readTables(buildFont(bases[kind], r)).keys()];
    for (const r of [{ parts: [] }, only("numbers"), { parts: [{ id: "typos", look: "plain" as const }] }]) expect(tags(r)).not.toContain("CPAL");
    expect(tags(only("cuss"))).toContain("CPAL");
  });

  test("a painted letter reaches as far as its colors do, or a Mac cuts them off in apps like Cursor", () => {
    const parts = PARTS.map(({ id }) => ({ id }));
    for (const r of [{ parts, words: ["bitcoin"] }, { parts: parts.filter(({ id }) => id !== "own" && id !== "code"), everyLook: true }]) {
      const f = buildFont(bases[kind], r), layers = layersOf(f), box = boxOf(f), painted = Array.from({ length: bases[kind].info.glyphs }, (_, g) => g).filter((g) => layers(g).length);
      const cut = painted.filter((g) => { const all = box(g); return layers(g).some(([shape]) => { const one = box(shape); return one && !(all && all[0] <= one[0] && all[1] <= one[1] && all[2] >= one[2] && all[3] >= one[3]); }); });
      expect(painted.length).toBeGreaterThan(1000);
      expect(cut).toEqual([]);
    }
  });

  test("a build is quick", () => {
    const words = Array.from({ length: 1000 }, (_, i) => `word${i.toString(36)}`);
    buildFont(bases[kind], all(words));
    const t = performance.now();
    for (let i = 0; i < 5; i++) buildFont(bases[kind], all(words));
    console.log(kind, "everything on plus 1,000 own words:", ((performance.now() - t) / 5).toFixed(1), "ms");
  });
});

/** The names inside a font file, by number. */
function names(font: Uint8Array): Record<number, string> {
  const { data } = readTables(font).get("name")!, v = new DataView(data.buffer, data.byteOffset, data.byteLength), text = new TextDecoder("utf-16be"), out: Record<number, string> = {};
  for (let i = 0, at = 6; i < v.getUint16(2); i++, at += 12) if (v.getUint16(at) === 3) out[v.getUint16(at + 6)] = text.decode(data.subarray(v.getUint16(4) + v.getUint16(at + 10), v.getUint16(4) + v.getUint16(at + 10) + v.getUint16(at + 8)));
  return out;
}

test("programs that keep fonts can tell two of them apart", () => {
  const made = [only("cuss"), only("slop"), only("own", ["bitcoin"]), only("own", ["ethereum"])].flatMap((r) => [bases.sans, bases.mono].map((b) => buildFont(b, r))), ids = made.map((f) => names(f)[3]);
  expect(new Set(ids).size).toBe(made.length);
  expect(new Set(made.map((f) => names(f)[5])).size).toBe(made.length);
  expect(names(buildFont(bases.sans, only("cuss")))[3]).toBe(ids[0]); // and the same choices always give the same font
  for (const f of made) {
    const { data } = readTables(f).get("head")!, revision = new DataView(data.buffer, data.byteOffset).getUint32(4) / 65536;
    expect.soft(revision).toBeCloseTo(Number(VERSION), 4);
    expect.soft(names(f)[5]).toMatch(new RegExp(`^Version ${revision.toFixed(3)}; [0-9a-f]{8}$`));
    expect.soft(names(f)[6]).toBe(`${names(f)[1].replace(/ /g, "")}-Regular`);
  }
});

test("letters and their description must come from the same build", () => {
  const ttf = new Uint8Array(readFileSync("src/base/sans.ttf")), info = (kind: string) => JSON.parse(readFileSync(`src/base/${kind}.json`, "utf8")), licence = readFileSync("public/OFL.txt", "utf8");
  expect(() => openBase(ttf, info("sans"), licence)).not.toThrow();
  expect(() => openBase(ttf, info("mono"), licence)).toThrow("did not load properly");
  expect(() => openBase(ttf, { ...info("sans"), glyphs: info("sans").glyphs + 1 }, licence)).toThrow("did not load properly");
});
