// Keys and passwords. A font has no memory, so while it reads "password = hunter2222" it swaps letters for working copies that say
// how far along it is: the label, then the sign, then the value. Whatever is not hidden by the end is turned back.
// After a label that can only mean a password everything is hidden, whatever it looks like. What stays readable is on a short list in
// lists/secrets.ts, and only as the whole value: "password: string" is a type, and "password: string.1234" is a password.
import type { Form } from "../engine/glyphs";
import { CONTEXT, SWAP } from "../engine/rules";
import { chain, classRules, single, type Act, type Rule } from "../engine/tables";
import { Alphabet, BLOCK, type Dark, type Writer } from "../engine/writer";
import * as lists from "./lists/secrets";
import { DIGITS, SPACE } from "./shapes";

const SIGNS = "@#$%^&*", KINDS = ["\"“”", "'‘’", "`"], QUOTES = KINDS.join(""), OPEN = "([{<", CLOSE = ")]},;:.!?>", A_TO_Z = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// On the last letter of a label, and on the quotes and spaces after it. The lists of names say what each kind means.
const STRONG: Form = "s0", PHRASE: Form = "s1", WEAK: Form = "s2", SPOKEN: Form = "s3", LABELS = [STRONG, PHRASE, WEAK, SPOKEN];
// On the character right before a value. ARMED: hide it. MAYBE: hide it if it has a digit or a sign in it. QUOTED: hide it up to the closing quote. LINE: hide the rest of the line.
const ARMED: Form = "s4", MAYBE: Form = "s5", QUOTED: Form = "s6", LINE: Form = "s9", VALUES = [ARMED, LINE, MAYBE];
// LOGIN: the second colon in "https://nick:hunter2222@example.com". DEAD: this looked like the start of a value, and it is not.
const LOGIN: Form = "s7", DEAD: Form = "s8";
// LONGER: the last letter of a name that goes on, as in DB_PASSWORD_PROD (for a phrase that is LINE). LEADS: the dot in "user.password", which leads to a name.
const LEADS: Form = "s10", LONGER: Form = "s11";
// Those two have no other use on spaces. BETWEEN: the words from "the password for" up to "is". ASIDE: the space in "the password, …".
// And this one has none on a colon. GIVEN: the one in "curl -u nick:hunter2222", which only ever has a password behind it.
const BETWEEN: Form = LEADS, ASIDE: Form = LONGER, GIVEN: Form = LONGER, STATES: Form[] = [...LABELS, ...VALUES, QUOTED, LOGIN, DEAD, LEADS, LONGER];

const times = <T>(n: number, x: T) => new Array<T>(n).fill(x), upTo = <T>(n: number, make: (n: number) => T) => Array.from({ length: n }, (_, i) => make(i + 1));
/** No space, one, two and so on, as classes of a rule in which 2 is a space. */
const spaces = (most: number) => [[], ...upTo(most, (n) => times(n, 2))];
const longestFirst = (list: string[]) => [...new Set(list)].sort((a, b) => b.length - a.length);
const isPlain = (c = " ") => /[a-z0-9#]/i.test(c);
/** A text as symbols. "d$" is a d that ends a word, and `next` is what comes after the text. */
const spell = (text: string, a: Alphabet, next = " ") => [...text].map((c, i, all) => a.id(isPlain(c) && !isPlain(all[i + 1] ?? next) ? `${c}$` : c));

/** The start of a known kind of key hides the rest of it, and so does "password =" and everything people write like it. */
export function secrets(w: Writer, look: Dark) {
  const { g } = w, { word, chars } = w.info, letters = w.letters;
  const p = (list: string) => g.some(list, "p"), live = (list: string) => w.live(list), on = (states: Form[], list = chars) => g.some(list, ...states);
  const every: Form[] = ["p", "f", "t", ...STATES], any = (list: string) => on(every, list), solid = [...any(w.ink), ...w.others];
  const without = (set: number[], ...out: number[][]) => { const no = new Set(out.flat()); return set.filter((x) => !no.has(x)); };
  const put = (state: Form): Act[] => [[0, w.mark(state)]], signs = [...chars].filter((c) => !word.includes(c)).join("");
  // Does a value go on? With anything but a closing sign or a quote mark, or with one of those and then more.
  const goesOn = without(solid, any(CLOSE + QUOTES + "|…")), onwards = [[1], [2, 1], [2, 2, 1], [2, 2, 2, 1], [2, 2, 2, 2], [3, 1]];
  const capitals = [...word].filter((c) => c !== c.toLowerCase()).join(""), small = [...word].filter((c) => !capitals.includes(c)).join(""), caps = capitals + DIGITS;

  // 1. Keys that say what they are: "sk-ant-…". The last letter of the start is picked.
  const exactly = new Alphabet((s) => g.some(s[0], s[1] ? "f" : "p")), key = live(word + "-_/+=~.");
  const start = (s: string, after: number[]): Rule => ({ seq: spell(s, exactly, "x"), after, acts: [[s.length - 1, w.mark("t")]] }), known = longestFirst(lists.SECRET_STARTS), starts = known.map((s) => start(s, times(16, 1)));
  const endless = known.filter((s) => [...s].every((c) => word.includes(c))).map((s) => start(s, times(BLOCK - s.length, 1))); // the first part of a "eyJ…" can be longer than a block
  const notStarts = lists.NOT_STARTS.map((s): Rule => ({ seq: spell(s, exactly, "x"), acts: [] }));
  w.rules.step(CONTEXT, [...w.midWord("", classRules(exactly.classes, endless, { ahead: [live(word)] })), ...classRules(exactly.classes, [...notStarts, ...starts], { ahead: [key] })]);

  // 2. Labels. A capital inside a word can start one too, as in "dbPassword". A # in a name is any digit, as in "password1".
  const loosely = new Alphabet((s) => g.some(s[0] === "#" ? DIGITS : g.alike(s[0]), s[1] ? "f" : "p")), numbered = (list: string[]) => list.flatMap((n) => [n, `${n}#`, `${n}##`]);
  const kinds: [string[], Form][] = [
    [[...numbered(lists.SECRET_NAMES), ...lists.SAID_NAMES], STRONG], [[...numbered(lists.SECRET_PHRASES), ...lists.SAID_PHRASES], PHRASE],
    [numbered(lists.WEAK_NAMES), WEAK], [lists.SPOKEN_NAMES, SPOKEN], [lists.SENTENCES, MAYBE],
  ];
  const stateOf = new Map(kinds.flatMap(([list, state]) => list.map((n): [string, Form] => [n, state]))), names = longestFirst([...stateOf.keys()]);
  const labels = names.map((n): Rule => ({ seq: spell(n, loosely), acts: [[n.length - 1, w.mark(stateOf.get(n)!)]] }));
  const signed = lists.KEYS.flatMap((n) => [":", "=", " :", " ="].map((x): Rule => ({ seq: spell(n + x, loosely), peek: x.length, acts: [[n.length - 1, w.mark(STRONG)]] }))); // "Access Key: …"
  const opens: Act[] = [[0, w.to("p", "f")]];
  w.rules.step(CONTEXT, [
    // A quote mark that opens a text gets the mark for the last letter of a word, which has no other use on it. See quotedValue.
    chain([p(SPACE + "([{=,+"), g.some("bBfFrRuU", "f")], [p(QUOTES)], [], opens), // f"Password: {x}"
    chain([[...w.wordAnyForm, ...p(")]}.!?%*…")]], [p(QUOTES)]), chain([], [p(QUOTES)], [without([...live(w.ink), ...w.others], p(CLOSE), p(QUOTES))], opens),
    chain([without(p(w.ink), p("([{<=,+:;&|>"))], [p(QUOTES)]), chain([], [p(QUOTES)], [p(CLOSE), live(word)], opens), // "?password=" and ">Password:"
    chain([p("([{=,+")], [p(QUOTES)], [p(SPACE), live(word)], opens), chain([p("([{=,+"), p(SPACE)], [p(QUOTES)], [p(SPACE), live(word)], opens), // prompt(" Password: ")
    chain([p(SPACE), p("-")], [g.some("u", "f")], [p(SPACE)], put(LOGIN)), chain([..."--use"].map(p), [g.some("r", "f")], [p(SPACE)], put(LOGIN)), // curl -u nick:…
    chain([p(capitals)], [live(word)]), ...w.within(w.wordAnyForm, live(small), { ahead: live(word) }), ...classRules(loosely.classes, [...signed, ...labels]),
  ]);

  // 3. From the label to the value, one character at a time. Rules here start at a space or a sign, so ordinary words go by quickly.
  const user = live(word + "-_.%+~$@\\/"), given = on([GIVEN], ":"), sure = [STRONG, PHRASE], sign = p("=:"), four = times(4, solid), wordy = [...live(word), ...w.others], quotes = live(QUOTES), quote = [[quotes], [p(SPACE), quotes]], then = (x: Form) => (x === STRONG ? ARMED : x === PHRASE ? LINE : MAYBE);
  const path = [
    chain([], [on([STRONG], word)], [p("_-")], [[0, w.to(STRONG, LONGER)]]), chain([], [on([PHRASE], word)], [p("_-")], [[0, w.to(PHRASE, LINE)]]), ...longerNames(), ...logins(),
    chain([p("_"), p("K"), p("E"), g.some("Y", "f")], [p("=")], four, put(ARMED)), // APP_KEY=…
    ...lists.SCHEMES.map((s) => chain([on([ARMED, MAYBE, QUOTED], signs)], [...s].map((c, i) => (i + 1 < s.length ? p(c) : on(["f", MAYBE, ...LABELS], c))).concat([p(SPACE)]), [[...wordy, ...p("<$")], ...four], [[s.length, w.mark(ARMED)]])), // the word after "Bearer" is the value
    chain([..."IDENTIFIED BY"].map(live), [p(SPACE)], [quotes], put(ARMED)),
    // {"name": "DB_PASSWORD", "value": "…"} and <add key="DbPassword" value="…">
    ...[on(sure, word), on([WEAK], caps)].flatMap((name) => {
      const value = [..."value"].map((c, i) => g.some(g.alike(c), i < 4 ? "p" : "f")), end = on([...sure, WEAK], QUOTES);
      return [...quote.map((q) => chain([name, end], [p(","), ...q, ...value], [], [[q.length + 5, w.mark(STRONG)]])), chain([name, end, on([...sure, WEAK], SPACE)], value, [], [[4, w.mark(STRONG)]])];
    }),
    ...LABELS.flatMap((x) => [
      chain([on([x], word + "*\\")], [live(QUOTES + "*\\")], [], put(x)), // "password", **password** and \"password\"
      chain([on([x], QUOTES)], [p("]")], [], put(x)), // ["password"]
      ...(sure.includes(x) ? [chain([p("iIaA"), on([x], "sS")], [p(SPACE)], [], put(then(x)))] : []), // my password is …
      chain([on([x])], [p(SPACE)], [], put(x)),
      chain([on([x], word + "*"), on([x], SPACE)], [p("-–—|")], [p(SPACE)], put(MAYBE)), chain([on([x], SPACE)], [p("|")], [p(SPACE)], put(MAYBE)), // PIN - 1234 and | PIN    | 1234 |
    ]),
    // "Password (temporary): …" and "Seed phrase (24 words): …": both brackets take over from the label. A password after that needs a digit or a sign,
    // because manuals say "password (string): Password to use".
    ...[...sure, SPOKEN].map((x) => chain([on([x], word + QUOTES + "*"), on([x], SPACE)], [p("(")], [], put(x))),
    ...lists.ASIDES.map((t) => chain([on([PHRASE], "("), ...[...t].map((c) => g.some(g.alike(c), ...every))], [p(")")], [], put(DEAD))),
    ...classRules([p(")")], upTo(28, (n) => [PHRASE, SPOKEN].map((x, i): Rule => ({ before: [i + 1, ...times(n, 3)], seq: [1], acts: put(x) }))).flat(), { back: [on([PHRASE], "("), on([STRONG, SPOKEN], "("), any(word + QUOTES + SPACE + "-_/.,;!?+&#%")] }),
    ...classRules([on([MAYBE], ":")], upTo(30, (n): Rule => ({ before: [1, ...times(n, 2)], seq: [1], acts: [[0, w.to(MAYBE, LINE)]] })), { back: [on([PHRASE], SPACE), without(any(word + QUOTES + SPACE + "-_/.@+*()&#"), on([PHRASE], SPACE))] }), // seed phrase for my Ledger: …
    // TOKEN=… and TOKEN = …, but not token = lexer.next(), and not PASS=12
    chain([on([WEAK], word)], [p("=")], four, put(ARMED)), chain([on([WEAK], word)], [p("=")]),
    ...upTo(3, (n) => chain([on([WEAK], caps), on([WEAK], SPACE)], [p("=")], [...times(n - 1, p(SPACE)), ...four], put(ARMED))),
    ...LABELS.map((x) => chain([on([x])], [sign], [], put(then(x)))),
    ...classRules([sign], LABELS.flatMap((x, i) => [[], [3]].flatMap((hash) => [[], [2]].map((gap): Rule => ({ before: [i + 4, i + 8, ...hash, 1, ...gap], seq: [1], acts: put(then(x)) })))), { back: [live(DIGITS), p(SPACE), p("#"), ...[letters, SPACE].flatMap((list) => LABELS.map((x) => on([x], list)))] }), // Password #2: …
    ...classRules([p(">")], upTo(24, (n): Rule => ({ before: [1, 2, ...times(n, 3)], seq: [1], acts: [] })), { back: [p("<"), p("/"), any(word + "_-")] }), // nothing comes after </password>
    ...sure.map((x) => chain([on([x], word)], [p(">")], [], put(then(x)))), chain([on([WEAK], word)], [p(">")], four, put(ARMED)), // <password>…
    chain([on(sure, word)], [p("(")], [quotes], put(ARMED)), // .password("…")
    chain([on(sure, SPACE)], [quotes], [], put(QUOTED)), // with password '…'
    ...quote.flatMap((q) => [
      chain([on([...sure, WEAK], capitals), on([...sure, WEAK], QUOTES)], [p(",")], q, put(ARMED)), // getenv("DB_PASSWORD", "…")
      chain([on([...sure, WEAK], capitals), on([...sure, WEAK], SPACE)], [p("|?"), p("|?")], q, [[1, w.mark(ARMED)]]), // DB_PASSWORD || "…"
      chain([on(VALUES, "=")], [p(">")], q, put(ARMED)), // 'password' => '…'
      chain([on([ARMED, LINE], "=")], [p("=")], q, put(ARMED)), chain([on([ARMED, LINE], "=")], [p("=")], [p("="), ...q], put(ARMED)), // password === "…"
    ]),
    // password == other, password=>x and Password::min(8) are code, so there it takes a digit or a sign. A setting in capitals has no code after it: its password starts with that sign.
    chain([any(capitals), on([ARMED, LINE], "=")], [p("=>")], [solid]), chain([on([ARMED, LINE], "=")], [p("=")], [solid], put(MAYBE)), chain([on(VALUES, "=")], [p(">")], [], put(MAYBE)),
    chain([on([ARMED, LINE], ":")], [p(":")], [solid], put(MAYBE)),
    chain([on([MAYBE], word)], [p(":")], [], put(MAYBE)), // pin is: …
    chain([on([ARMED, MAYBE], ":")], [p("=")], [], put(ARMED)), chain([on([LINE], ":")], [p("=")], [], put(LINE)), // :=
    ...spaces(4).map((gap) => chain([on([LINE], "["), ...gap.map(() => on([LINE], SPACE))], [quotes], [], put(LINE))), // "mnemonic": ["…", "…"]
    ...spaces(3).flatMap((gap) => classRules([p(",")], upTo(24, (n): Rule => ({ seq: [1], after: [...gap, 1, ...times(n, 3), 1, 4], acts: [] })), { ahead: [quotes, p(SPACE), live(word + "_-"), p(":")] })), // {"seed": "…", "name": "…"}
    ...classRules([p(",")], upTo(16, (n) => spaces(2).flatMap((late) => spaces(3).map((gap): Rule => ({ before: [1, 3, ...times(n, 4), 5, ...late], seq: [1], after: [...gap, 1], acts: put(LINE) })))).flat(), { back: [on([LINE], signs), p(SPACE), on([QUOTED], QUOTES), live(letters), quotes], ahead: [quotes, p(SPACE)] }), // seed phrase: "…", "…"
    ...VALUES.flatMap((x) => [
      chain([on([x], ":")], [p("*_"), p("*_")], [p(SPACE)], [[0, w.mark(x)], [1, w.mark(x)]]), chain([on([x], ":")], [p("*_")], [p(SPACE)], put(x)), // **Password:** …
      chain([on([x], signs)], [p("\\")], [quotes], put(x)), // \"password\":\"…\"
      ...spaces(4).map((gap) => chain([on([x], signs)], [p("([")], [...gap.map(() => p(SPACE)), quotes], put(x))), // "password": ["…"]
      chain([on([x], SPACE)], [p("-–—:=")], [p(SPACE)], put(x)), // my password is - …
      chain([on([x])], [p(SPACE)], [], put(x)), chain([on([x])], [quotes], [], put(QUOTED)),
    ]),
  ];
  w.rules.step(CONTEXT, path);
  w.rules.step(CONTEXT, joining());

  /** "A password such as …", "the password, which is …" and "the password for the staging site is …". The marks go on the spaces, so words go by quickly here too. */
  function joining() {
    const space = p(SPACE), said = (t: string) => [...t].map((c) => (c === " " ? any(SPACE) : g.some(g.alike(c), ...every)));
    const toValue = [...space, ...p(":")], label = on([STRONG, SPOKEN], word + QUOTES + "*"), after = on([STRONG, SPOKEN, MAYBE, ARMED], SPACE), between = on([BETWEEN], SPACE), opened = on([...sure, SPOKEN], "("), inside = without(any(word + QUOTES + "-_/.@+:*()&#"), opened, on([DEAD], ")")), to = on([MAYBE], "oO");
    return [
      ...lists.JOINING.map((t) => chain([after, ...said(t)], [toValue], [], put(MAYBE))),
      ...lists.JOINING_ASIDE.map((t) => chain([label, p(","), on([ASIDE], SPACE), ...said(t)], [space], [], put(MAYBE))),
      chain([label, p(",")], [space], [], put(ASIDE)),
      ...lists.GOES_ON.map((t) => chain([on([...sure, SPOKEN], SPACE), ...said(t)], [space], [], put(BETWEEN))),
      ...["is", "was", "will be", "should be"].map((t) => chain([between, ...said(t)], [toValue], [], put(MAYBE))),
      chain([between], [p(":=")], [space], put(MAYBE)), // password for admin = …
      chain([[...any(".,;!?"), ...on([MAYBE], ":")]], [space]), // a sentence ends here
      ...classRules([space], upTo(14, (n): Rule => ({ before: [1, 2, ...times(n, 3)], seq: [1], acts: put(BETWEEN) })), { back: [to, on([MAYBE], SPACE), without(any(letters), to)] }), // the password to open it is …
      ...classRules([space, p(":=")], upTo(24, (n) => { const before = [1, ...times(n, 2)]; return [{ before, seq: [1], acts: put(BETWEEN) }, { before, seq: [2], after: [1], acts: put(MAYBE) }]; }).flat(), { back: [[...between, ...opened], inside], ahead: [space] }),
    ];
  }

  /** DB_PASSWORD_PROD=… and db_password_prod: …, but not PASSWORD_MIN_LENGTH=8. With or without a space before the sign. */
  function longerNames() {
    const gap = any(SPACE), inCaps = new Alphabet((s) => (s === " " ? gap : s === "_" ? p(s) : live(s))), [NAME, PHRASED, WEAKLY, MORE, GAP] = [1, 2, 3, 4, 5];
    const settings = lists.SETTINGS.flatMap((x) => ["", " "].map((end): Rule => ({ before: [...`_${x}${end}`].map((c) => inCaps.id(c)), seq: [1], acts: [] })));
    const inCapitals = upTo(19, (n) => [[], [GAP]].flatMap((end) => {
      const before = (kind: number) => [kind, ...times(n + 1, MORE), ...end];
      return [{ before: before(NAME), seq: [1], acts: put(ARMED) }, { before: before(PHRASED), seq: [1], acts: put(LINE) }, ...[[], [2]].map((space): Rule => ({ before: before(WEAKLY), seq: [1], after: [...space, 1, 1, 1, 1], acts: put(ARMED) }))];
    })).flat();
    const loose = new Alphabet((s) => (s === "name" ? on([LONGER, WEAK], word) : s === "phrase" ? on([LINE], word) : s === " " ? gap : s === "_" ? p("_-") : g.some(g.alike(s), "p", "f")));
    const places = lists.PLACES.flatMap((x) => ["", " "].flatMap((end) => (["name", "phrase"] as const).map((n): Rule => ({ before: [n, ...`_${x}${end}`].map((c) => loose.id(c)), seq: [1], acts: put(n === "name" ? ARMED : LINE) }))));
    return [
      ...classRules([sign], settings, { back: inCaps.classes }), ...classRules([sign], places, { back: loose.classes }),
      ...classRules([sign], inCapitals, { back: [on([LONGER], word), on([LINE], word), on([WEAK], caps), [...live(A_TO_Z + DIGITS), ...p("_")], gap], ahead: [solid, p(SPACE)] }),
    ];
  }

  /** https://nick:…@example.com and curl -u nick:… */
  function logins() {
    const [COLON, SLASH, USER] = [1, 2, 3], login = (...before: number[]): Rule => ({ before, seq: [1], acts: put(LOGIN) });
    // "docker run -u 1000:1000" has two short numbers there, and no password.
    const ids = upTo(6, (n) => { const before = [1, ...times(n, 2)]; return [...upTo(7, (m): Rule => ({ before, seq: [1], after: [...times(m - 1, 2), 1], acts: put(GIVEN) })), { before, seq: [1], after: times(7, 2), acts: put(GIVEN) }, { before, seq: [1], acts: [] }]; }).flat();
    return [
      ...["docker", "oci", "at"].map((x) => chain([...x].map(live), [p(":")], [p("/"), p("/")], put(DEAD))), // docker://node:22 has no password in it
      ...classRules([p(":")], [login(COLON, SLASH, SLASH), ...upTo(60, (n) => login(COLON, SLASH, SLASH, ...times(n, USER)))], { back: [p(":"), p("/"), live(word + "-_.%+~$")] }),
      ...classRules([p(":")], ids, { back: [on([LOGIN], SPACE), live(DIGITS)], ahead: [without(solid, any(DIGITS)), live(DIGITS)] }),
      ...classRules([p(":")], upTo(40, (n) => [[1], [1, 2]].map((start): Rule => ({ before: [...start, ...times(n, 3)], seq: [1], after: [1], acts: put(GIVEN) }))).flat(), { back: [on([LOGIN], SPACE), quotes, user], ahead: [solid] }),
      ...classRules([p(":")], upTo(40, (n): Rule => ({ before: [1, 2, ...times(n, 3)], seq: [1], after: [1, 2], acts: put(GIVEN) })), { back: [on([LOGIN], SPACE), quotes, user], ahead: [p(SPACE), solid] }), // curl -u "nick: my pass"
      ...lists.COMMANDS.map((t) => chain([...t].map(live), [p(SPACE)], [], put(ARMED))), chain([..."sshpass -"].map(live), [live("p")], [without(solid, any("="))], put(ARMED)), // and sshpass -phunter2222
      chain([on([GIVEN], ":")], [quotes], [], put(QUOTED)), // curl -u nick:'…'
      chain([on([LOGIN], letters)], [p(SPACE)], [], put(LOGIN)),
    ];
  }

  // 4. Which signs lead to a name: the dot in user.password, the bracket in form["api_key"], the dollar in $DB_PASSWORD. Not in "user.password!2024".
  const leads = Array.from({ length: 25 }, (_, n) => [[3], [4, 1], []].map((x): Rule => ({ seq: [1], after: [...times(n, 1), 2, ...x], acts: x.length ? [] : put(LEADS) }))).flat();
  w.rules.step(CONTEXT, [chain([], [p("$:@{")], [live(DIGITS)]), ...classRules([p(".[($:@{")], leads, { ahead: [[...live(word), ...on([WEAK, SPOKEN, MAYBE, LONGER, LINE], word), ...p("_$.[(:?"), ...quotes], on(sure, letters), any("@#%^&*+~=\\"), p("!")] })]); // and no name starts with a digit

  // 5. What stays readable. Then follow the path again, because "string" is a label now and the word after "Bearer" is a value.
  w.rules.step(CONTEXT, readable());
  w.rules.step(CONTEXT, path);
  w.rules.step(CONTEXT, asides());

  /** The first rule that fits wins, so a rule that does nothing means "no, hide it". */
  function readable() {
    const drop: Act = [0, w.rules.helper("dead", SWAP, () => [single([ARMED, MAYBE, QUOTED, LINE, GIVEN].flatMap((x) => g.move(x, DEAD)))])], start = [...on([ARMED, LINE], signs), ...given], started = [...on([ARMED, LINE, QUOTED, MAYBE], signs), ...given];
    const last: Form[] = ["f", MAYBE, ...LABELS], lead = (c: string) => on(["p", LEADS], c), blank = g.some(SPACE, "p", "t"), rule = (seq: number[], acts: Act[], after: number[] = []): Rule => (after.length ? { seq, acts, after } : { seq, acts });
    // Letters in any case, or exactly as they are. "▸" is the character before the value, and a # is any digit unless it has to be exact.
    const spelled = (before: number[], exact = false) => new Alphabet((s) => (s === "▸" ? before : s === " " ? blank : s[0] === "#" && !exact ? g.some(DIGITS, s[1] ? "f" : "p") : s[1] ? g.some(g.alike(s[0], exact), ...last) : isPlain(s) ? g.some(g.alike(s, exact), "p") : lead(s)));
    const more = { ahead: [goesOn, lead(CLOSE + "|…"), quotes] };

    // Code, in the exact letters.
    const before = spelled(on([ARMED, MAYBE, QUOTED], signs), true), code = spelled(started, true), link = spelled(started), [QUOTE, SHUT, ODD] = [1, 2, 3];
    const then = (list: string[], after: number[][]) => list.flatMap((t) => after.map((x) => rule(spell(`▸${t}`, code), x[0] === ODD ? [] : [drop], x)));
    const whole = lists.CODE_WHOLE.map((t) => spell(`▸${t}`, code)), slashed = { ahead: [any("<"), any("/")] }; // <label>(optional)</label>
    const names = new Alphabet((s) => (s === "▸" ? started : s === "→" ? on([LEADS], ".[(") : s === "⇢" ? on([LEADS], "$:@{") : g.some(s[0], ...(s[1] ? last : ["p" as Form]))));
    // Said about the password: "8 characters or more". And $1 and {0}.
    const unlessMore = (seq: number[]) => [...onwards.map((x) => rule(seq, [], x)), rule(seq, [drop])], amount = spelled(started);
    const counted = [...lists.AMOUNTS.flatMap((t) => [" ", "x"].map((next) => rule(spell(`▸${t}`, amount, next), [drop]))), ...["$#", "$##", "{#}"].flatMap((t) => unlessMore(spell(`▸${t}`, amount)))];
    // <password> and {value}, but not <abc123> or <abc>123.
    const blanks = upTo(24, (n) => [[2, 3], [4, 5]].flatMap(([open, shut]) => unlessMore([1, open, ...times(n, 6), shut])).concat(rule([1, 2, ...times(n, 6), 1], [drop]))).flat(); // the > of <password> is marked by now
    // <password></password> and <label>Password:</label>
    const tags = upTo(12, (n) => [rule([1, 2, 3, ...times(n, 4), 5], [], [1]), rule([1, 2, 3, ...times(n, 4), 5], [drop])]).flat();
    // checkPassword = (text) => …, (text: string) and (text = "")
    const functions = upTo(20, (n) => [[4, 6, 7, 7], [4, 5], [5, 6], [1, 1], [6, 7, 6]].map((end) => rule([1, 2, ...times(n, 3), ...end], [drop]))).flat();
    // ${DB_PASSWORD}, {{ password }} and $(cat file), but not "${T4<nS": it takes a name, and then an end.
    const named = (seqs: number[][]) => Array.from({ length: 31 }, (_, n) => seqs.map((x) => rule(x, [drop], [...times(n, 1), 2]))).flat(), inName = any(word + "_.-/$@");
    // Nothing there but up to three brackets or commas: "password: {" or "(password:)". When anything follows they are part of the value: ((abc123)).
    const empty = [...upTo(3, (n) => rule([1, ...times(n, 2)], [], [1])), rule([1, ...times(4, 2)], []), rule([1, 2], [drop])];
    // Ordinary words. First the ones that are only the start of the value: "string.1234", "wrong!23".
    const capital = [p(letters), g.some(letters, ...last)], wordOf = (n: number) => [1, ...times(n - 1, 2), 3], upTo18 = (after: number[][]) => upTo(18, (n) => after.map((x) => rule(wordOf(n), [], x))).flat();
    const spaced = on([ARMED, LINE], SPACE), is = spelled(spaced), nothing = spelled(start), type = spelled(without(start, any("="))), quoted = spelled(on([QUOTED], signs)), little = spelled(spaced), seed = spelled(on([ARMED], signs));
    const stays = (t: string): Act[] => [drop, [t.length, w.mark(STRONG)]]; // "password: string = …" sets one, so "string" is a label now
    // A word that may still turn out to be on a list has to be shaped again when the next one comes. See Writer.tie. The same for "abcd efgh ijkl mnop".
    // And when you take "not" out of "my password is not hunter", the word after it becomes the value, so those two belong together as well.
    // After "seed phrase:" a word like "must" or "about" only stays readable when no other word comes after it. Nor may one follow "12 words", and "1 word 2 world" is a numbered list.
    const inLine = on([LINE], signs), gap = [...blank, ...without(any(CLOSE + QUOTES + "|…-–—/·•+&"), any(">"))], another = { ahead: [gap, [...live(letters), ...w.others], live(DIGITS)] }, afterGap = (most: number, x: number) => upTo(most, (n) => [...times(n, 1), x]);
    const numbered = upTo(2, (d) => upTo(7, (n) => afterGap(3, 3).map((after) => rule([1, ...times(d, 2), 3, ...times(n + 2, 4), 5], [], after))).flat()).flat();
    const listed = spelled(inLine), many = [...["# word", "## word", "# words", "## words"].flatMap((t) => afterGap(4, 2).map((after) => rule(spell(`▸${t}`, listed), [], after))), ...[[2], ...afterGap(4, 2)].map((after) => rule(spell("▸return;", listed), [], after))];
    const next = [[...blank, ...on([MAYBE], SPACE)], live(letters)], company = [[1, 2], []], first = without(solid, started), groups = [1, 2, 3, 4, 5].map((n) => [1, ...times(n, [2, 2, 2, 3, 4]).flat()]);
    return [
      ...classRules(before.classes, lists.SCHEMES.flatMap((s) => [rule(spell(`▸${s}`, before), [drop], [1]), rule(spell(`▸${s} `, before), [drop], [2])]), { ahead: [on([ARMED], SPACE), quotes] }),
      chain([any(capitals)], [on([ARMED, LINE], "="), p("=>")], [solid]), chain([], [on([ARMED, LINE], "="), p("=")], [], [drop]), chain([], [on([ARMED, LINE], ":"), p(":")], [], [drop]), // password == other
      ...classRules(names.classes, [...lists.PATHS.map((t) => rule(spell(`▸${t}→`, names), [drop])), rule(spell("▸⇢", names), [drop])]),
      ...classRules(link.classes, lists.LINKS.map((t) => rule(spell(`▸${t}`, link), [drop]))), ...classRules([started, p("("), [...any(letters), ...p("_")], p(")"), p(":"), p(SPACE), p("=>")], functions),
      ...classRules([inLine, live(DIGITS), blank, ...capital], numbered, another), ...classRules(listed.classes, many, another),
      ...classRules(code.classes, [...then(lists.CODE, [[ODD], []]), ...then(lists.CALLS, [[QUOTE], [SHUT]])], { ahead: [quotes, p(")"), [...any(DIGITS + "@#%^&*+~=\\"), ...w.others]] }),
      ...classRules(code.classes, whole.map((seq) => rule(seq, [drop], [1, 2])), slashed), ...classRules(code.classes, whole.flatMap(unlessMore), more),
      ...classRules(amount.classes, counted, more),
      ...classRules([started, p("<"), p(">"), p("{"), p("}"), [...any(letters), ...on(["p", ...LABELS], "-_" + SPACE)]], blanks, more), ...classRules([start, p("<"), p("/"), any(letters), p(">")], tags, { ahead: [wordy] }),
      // curl -u "$USER:$PASS", but not "nick:$12345678" or "nick:$PASS123!", because no name starts with a digit or has a "!" behind it.
      chain([], [given, lead("$"), any(DIGITS), any(caps + "_")]), ...classRules([given, lead("$"), any(caps + "_")], upTo(30, (n) => { const seq = [1, 2, ...times(32 - n, 3)]; return [rule(seq, [], [4]), ...unlessMore(seq)]; }).flat(), { ahead: [goesOn, lead(CLOSE.replace("!", "") + "|…"), quotes, lead("!")] }),
      ...classRules([started, lead("$"), lead("{")], upTo(30, (n) => rule([1, 2, 3], [], [...times(n, 1), 2, 1])), { ahead: [live(word + "_"), lead("}")] }), // ${NAME}abc123
      ...classRules([started, lead("$#%"), lead("{")], named([[1, 2, 3, 3], [1, 2, 3], [1, 3, 3]]), { ahead: [inName, [...any("}:|?([" + SPACE), ...quotes]] }), ...classRules([started, lead("$%\\"), lead("(")], named([[1, 2, 3]]), { ahead: [inName, [...any(")" + SPACE), ...quotes]] }),
      chain([], [start, lead("{")], [quotes], [drop]), ...classRules([start, lead(OPEN + CLOSE + "|…-–—/")], empty, { ahead: [without([...goesOn, ...quotes], lead(OPEN + "-–—/"))] }),
      ...classRules([start, ...capital], upTo18(onwards), more),
      ...classRules(is.classes, longestFirst(lists.AFTER_IS).flatMap((t) => company.map((after): Rule => ({ before: [1], seq: spell(`▸${t}`, is), after, acts: [drop] }))), { back: [on(sure, "sS")], ahead: next }),
      ...classRules([inLine, ...capital], upTo18(upTo(3, (n) => [...times(n, 1), 2])), { ahead: [blank, [...live(word), ...w.others]] }),
      ...classRules(nothing.classes, lists.NOTHING.map((t) => rule(spell(`▸${t}`, nothing), stays(t)))), ...classRules(type.classes, lists.TYPES.filter((t) => /[^a-z]/.test(t)).flatMap((t) => onwards.map((x) => rule(spell(`▸${t}`, type), [], x))), more), ...classRules(type.classes, lists.TYPES.map((t) => rule(spell(`▸${t}`, type), stays(t)))),
      ...classRules(seed.classes, lists.TYPES_SEED.map((t) => rule(spell(`▸${t}`, seed), stays(t)))),
      ...classRules(listed.classes, lists.SMALL_WORDS.map((t) => rule(spell(`▸${t}`, listed), [drop], [1, 2, 3])), { ahead: [lead("."), blank, live(capitals)] }), // "Passphrase: required. Ask Nick."
      ...classRules([inLine, ...capital], upTo18(afterGap(4, 2)), another),
      ...classRules([on([QUOTED], signs), ...capital], upTo18([[1, 2]]), { ahead: [quotes, [...live(word), ...w.others]] }),
      ...classRules(quoted.classes, [...lists.NOTHING, ...lists.TYPES, ...lists.TYPES_SEED, ...lists.TYPES_QUOTED].map((t) => rule(spell(`▸${t}`, quoted), [drop], [1])), { ahead: [quotes] }),
      ...classRules(little.classes, [
        ...longestFirst(lists.SMALL_WORDS).flatMap((t) => company.map((after): Rule => ({ seq: spell(`▸${t}`, little), after, acts: [drop] }))),
        ...lists.SMALL_IF_MORE.map((t) => rule(spell(`▸${t}`, little), [drop], [1, 2])),
      ], { ahead: next }),
      ...classRules([on([ARMED], signs), p(word), g.some(word, "f"), blank], groups.flatMap((seq) => [rule(seq, [], [1]), rule(seq, [])]), { ahead: [solid] }),
      ...classRules([start, first], upTo(18, (n) => [rule([1, ...times(n, 2)], [], [1, 2]), rule([1, ...times(n, 2)], [], [1])]).flat(), { ahead: [blank, solid] }),
    ];
  }

  // 6. The value. What is hidden already says how far it goes: up to the next space, up to one kind of quote mark or the other, or to the end of the line.
  const phrase = [...any(w.ink + SPACE), ...w.others], unquoted = without(solid, any(QUOTES)), digit = live(DIGITS);
  const cover = () => w.cover(look, w.others), plain = cover(), line = w.cover(look, w.others, "phrase"), { hide } = plain;
  const inQuotes = KINDS.map((own) => ({ own: any(own), opens: g.some(own, "f"), start: on([QUOTED], own), rest: without(phrase, any(own)), cover: cover() }));
  const begins = without(unquoted, on([ARMED, LINE, MAYBE, QUOTED, DEAD]), given), from = (start: number[], first: number[], then: number[][] = [], lookup = hide) => chain([], [start, first], then, [[1, lookup]]);
  w.rules.step(CONTEXT, [
    chain([plain.on], [unquoted], [], [[0, hide]]), chain([plain.on], [any(QUOTES)], [without(unquoted, any(")]},;:.?><"))], [[0, hide]]), chain([plain.on], [any(QUOTES)], [any(CLOSE), wordy], [[0, hide]]), chain([line.on], [phrase], [], [[0, line.hide]]),
    ...inQuotes.flatMap(({ own, rest, cover: { on: hidden, hide } }) => [
      chain([hidden], [p("\\"), own], [without(phrase, any(")]},;:"))], [[0, hide], [1, hide]]), chain([hidden], [rest], [], [[0, hide]]), chain([hidden], [own], [wordy], [[0, hide]]), // "abc\"!@#" and "it's"
    ]),
    from(on(["t"]), key), ...urls(), ...inQuotes.flatMap(quotedValue), ...grouped(), ...inQuotes.slice(0, 2).flatMap(givenInQuotes), from([...on([ARMED], signs + "p"), ...given], begins), from(on([LINE], signs), begins, [], line.hide), ...notValues(), ...unsure(),
    chain([], [on([MAYBE, BETWEEN, ASIDE], SPACE)], [solid]), // the next word is still being typed
  ]);

  /** curl -u "nick:…" ends at that quote mark. */
  function givenInQuotes({ own, cover: { hide } }: (typeof inQuotes)[number]) {
    return classRules([given, [...begins, ...p(SPACE)]], upTo(40, (n): Rule => ({ before: [1, 2, ...times(n, 3)], seq: [1, 2], acts: [[1, hide]] })), { back: [on([LOGIN], SPACE), own, user] });
  }

  /** The password in a web address. "http://localhost:3000" has a port there: up to five digits, and then no more. */
  function urls() {
    const colon = on([LOGIN], ":"), at = any("@"), inLogin = without(unquoted, colon, at, any("/")), first: Act[] = [[1, hide]];
    const ports: Rule[] = [...upTo(5, (n) => ({ seq: [1, 2], after: [...times(n - 1, 2), 1], acts: first })), { seq: [1, 2], after: times(5, 2), acts: first }, { seq: [1, 2], acts: [] }];
    return [
      ...classRules([colon, inLogin, at], [...[[], [3]].flatMap((start) => upTo(58, (n): Rule => ({ seq: [1, ...start, ...times(n, 2), 3], peek: n + start.length, acts: first }))), { seq: [1, ...times(60, 2)], peek: 59, acts: first }, { seq: [1, 3, 3], peek: 1, acts: first }]),
      ...classRules([colon, digit], ports, { ahead: [[...live(letters + "_-!^=~+%&"), ...any("@"), ...w.others], digit] }),
      ...["port", "PORT"].map((x) => chain([], [colon, ...[...x].map(live)])), from(colon, [...live(letters + "!^_~+-"), ...w.others]),
    ];
  }

  /**
   * What a quote mark after a label opens. In input("Password: ") and prompt("Password:", "") it closes the text the label is in, so look back for the mark that opened that.
   * Never wait for the closing mark: browsers don't go back to what was typed before it.
   */
  function quotedValue({ own, opens, start, rest, cover: { hide } }: (typeof inQuotes)[number]) {
    const act: Act[] = [[1, hide]], odd = any(CLOSE + SPACE), first = without(rest, on([ARMED, LINE, MAYBE, QUOTED, DEAD]));
    const tooShort = [...upTo(3, (n) => times(n, 2)), [3], [4], [2, 3], [3, 2], [3, 3]].map((x): Rule => ({ seq: [1, ...x], after: [1], acts: [] }));
    const closing = upTo(60, (n): Rule => ({ before: [1, ...times(n, 2)], seq: [1], after: [1], acts: [] }));
    return [
      ...classRules([start], closing, { back: [opens, rest], ahead: [[...odd, ...any(QUOTES + "+&")]] }),
      chain([], [start, own], [wordy], act), chain([], [start, own, own], [solid], [[1, hide], [2, hide]]), chain([], [start, own]), // ""abc"" in a table, """abc""" and nothing at all
      ...classRules([start, odd, without([...any(signs), ...w.others], odd, any(QUOTES)), live(word)], tooShort, { ahead: [own] }), // token === "}", key: "..." and accesskey="h"
      from(start, first, [], hide),
    ];
  }

  /** Codes and passwords in groups: 123 456, 1234 5678, and "abcd efgh ijkl mnop" as Google writes them. With one or two spaces in between. */
  function grouped() {
    const gaps = (n: number): number[][] => (n < 1 ? [[]] : gaps(n - 1).flatMap((g) => [[...g, 1], [...g, 2]]));
    const shapes = (sizes: number[][]) => sizes.sort((a, b) => b.length - a.length || b[0] - a[0]).flatMap((s) => gaps(s.length - 1).map((gap): Rule => {
      const value = s.flatMap((n, i) => [...(i ? times(gap[i - 1], 4) : []), ...times(n - 1, 2), 3]);
      return { seq: [1, ...value], acts: [[1, w.each(value.length, hide)]] };
    }));
    return [
      ...classRules([on([ARMED, MAYBE], signs), p(DIGITS), g.some(DIGITS, "f"), p(SPACE)], shapes([[3, 3], [3, 3, 3], [4, 4], [4, 4, 4], [4, 4, 4, 4], [5, 5], [2, 2], [2, 2, 2], [2, 2, 2, 2], [1, 1, 1, 1], [1, 1, 1, 1, 1, 1]])),
      ...classRules([on([ARMED], signs), p(word), g.some(word, "f"), p(SPACE)], shapes([[4, 4, 4, 4], [4, 4, 4, 4, 4, 4]])),
    ];
  }

  /** With a digit or a sign in it, up to 24 letters in, and at least four characters long. */
  function unsure() {
    const [UNSURE, LETTERS, MIXED, BRACKET, ODD, REST] = [1, 2, 3, 4, 5, 6], start = [...on([MAYBE]), ...on([...sure, SPOKEN], SPACE)], label = on([MAYBE], ":="), names = [...LABELS, LONGER, LINE];
    const sets = [start, [...live(letters + "-_./"), ...on(names, letters), ...on([LEADS], ".")], [...live(DIGITS + SIGNS), ...on(names, DIGITS + "*"), ...on([LEADS], "$@")], on(["p", LEADS, ...LABELS], OPEN + "="), p("!?+~")], rest = without(solid, ...sets);
    const tail = (n: number): number[][] => (n < 1 ? [[]] : [LETTERS, MIXED, BRACKET, ODD, REST].flatMap((c) => tail(n - 1).map((t) => [c, ...t]))), mix = (...seq: number[]) => tail(4 - seq.length).map((t): Rule => ({ seq: [...seq, ...t], peek: seq.length + t.length - 2, acts: [[1, hide]] }));
    const mixes = Array.from({ length: 25 }, (_, n) => [LETTERS, BRACKET, ODD].flatMap((first) => mix(UNSURE, first, ...times(n, LETTERS), MIXED))).flat(), summer = upTo(20, (n) => mix(UNSURE, ...times(n, LETTERS), ODD, MIXED)).flat(); // and "Summer!2026"
    return [
      from(start, live(DIGITS + SIGNS), times(3, solid)),
      ...upTo(4, (n) => chain([label, ...times(n - 1, on([MAYBE], SPACE))], [on([MAYBE], SPACE), digit], times(2, digit), [[1, hide]])), from(label, digit, times(2, digit)), // cvv: 123
      ...classRules([...sets, rest], [...mixes, ...summer]),
    ];
  }

  /** Names like SHA-256 and sizes like 64-char have a digit in them too. */
  function notValues() {
    const start = [...on([MAYBE], signs), ...on([...sure, SPOKEN], SPACE)], ahead = [goesOn, on(["p", LEADS], CLOSE + "|…"), quotes];
    return [lists.NOT_VALUES, lists.SIZES].flatMap((list) => {
      const a = new Alphabet((s) => (s === "▸" ? start : g.some(s[0] === "#" ? DIGITS : g.alike(s[0]), s[1] ? "f" : "p")));
      const rules = longestFirst(list).flatMap((t) => [" ", "x"].flatMap((next) => {
        const seq = spell(`▸${t}`, a, next), all = [...t].map((_, i): Act => [i + 1, hide]);
        return [...onwards.map((after): Rule => ({ seq, after, acts: all })), { seq, acts: [] }];
      }));
      return classRules(a.classes, rules, { ahead });
    });
  }

  /** "The password, …, is": between commas only what looks like a password, a PIN or a key by itself. Lists have commas too. */
  function asides() {
    const digits = live(DIGITS), key = live(letters + "-_"), some = [...key, ...digits], more = [...live(word + "-_#$%^&*!"), ...p("@")];
    const aside = (...value: number[][]) => chain([], [on([ASIDE], SPACE)], value, [[0, w.to(ASIDE, ARMED)]]);
    return [
      ...upTo(24, (n) => aside(...times(n, some), [...p("#%^&*"), ...on(["p", LEADS], "$")], ...times(Math.max(0, 5 - n), more))), // K9$pWt2Lm
      ...upTo(20, (n) => aside(...times(n, some), on(["p", LEADS], "@"), digits, ...times(Math.max(0, 4 - n), more))), // River@2025, but not an address
      ...upTo(16, (n) => aside(...times(n + 3, some), digits, p("!"))), // River99!
      ...upTo(5, (n) => aside(...times(n + 3, digits), p(",.;)"))), // 4821
      ...upTo(15, (n) => aside(...times(n - 1, key), digits, ...times(16 - n, some))), // c1e7b2f9-4e92-40a1
    ];
  }

  // 7. Turn the rest back. The last letter of a word stays marked as one.
  const inWord = new Set(word);
  w.rules.step(SWAP, [single([...g.move("t", "p"), ...[...QUOTES].map((c): [number, number] => [g.at(c, "f"), g.at(c)]), ...STATES.flatMap((x) => [...chars].map((c): [number, number] => [g.at(c, x), g.at(c, inWord.has(c) ? "f" : "p")]))])]);

  w.tie([...names.map((n) => n.replace(/^#/, "2")).filter((n) => !n.includes("#")), ...lists.SCHEMES.map((x) => `: ${x}`), "identified by", "\" value"]);
  w.tie([...lists.JOINING, ...lists.JOINING_ASIDE, "will be", "should be"].filter((x) => x.includes(" ") && !x.startsWith("(")));
  // Half a label counts as well, for someone who types "password:" in front of a word that is already there.
  w.anyAfter([...names, ...lists.SCHEMES, ...lists.COMMANDS, "identified by", "-u", "--user", ...["password", "passwd", "passcode", "passphrase", "pwd"].flatMap((n) => upTo(n.length, (i) => n.slice(0, i)))]);
  w.keepTogether("=:-–—|"); w.keepTogether(w.ink, "=:"); w.keepTogether(">,?", QUOTES);
  w.notice(DIGITS + SIGNS + QUOTES + "=:-–—|?", DIGITS + SIGNS + "!?+~");
}
