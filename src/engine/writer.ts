import { TEXT, type Paint } from "./file";
import { Glyphs, isWord, UNDER, type BaseInfo, type Form, type Under } from "./glyphs";
import { BACKWARDS, CONTEXT, Rules, SPLIT, SWAP } from "./rules";
import { backwards, chain, classRules, multiple, single, type Act, type Rule, type Words } from "./tables";
import { LABELS } from "../parts/lists/secrets";

/** How a match is shown. */
export type Look = "blur" | "bar" | "wave" | "line" | "highlight" | "ink" | "thin" | "plain";

/** The looks that hide what is under them. */
export type Dark = "blur" | "bar";
export const isDark = (look: Look): look is Dark => look === "blur" || look === "bar";

/** What picked letters turn into. With a `tag`, only while that font feature is on. */
export interface Finish { tag?: string; map: [number, number][] }

/**
 * What can still change about a part in a finished font: the looks it can switch to, each with a font feature that does it, and where its color is
 * in the palette, with black or white for letters on top of it right after that. `under` says which forms its hidden letters take. No other part
 * can have the same ones, or the two would change together.
 */
export interface Loose { spare: { look: Look; tag: string }[]; ink?: number; under: Partial<Record<Width, Under>> }

/** How wide a cover is: for a key, or for a phrase with spaces in it. */
type Width = "key" | "phrase";

/** The longest phrase a font can match. Text engines stop looking after 64 letters. */
export const LONGEST = 60;

/** How many letters in a row are too many for a word. It is also the most a text engine takes in at once. */
export const BLOCK = 64;

const GREY = "#7d7d7d", SPACE = " \u00a0", times = <T>(n: number, x: T) => new Array<T>(n).fill(x);

/** A word right after one of these is part of a web address, file name, handle or code. */
const ADDRESS = "@/#_.\\~$&=?";

/** Black or white, whichever is easier to read on this colour. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.05 ? "#ffffff" : "#000000";
}

/** Names for groups of glyphs, turned into the class numbers that rules are written in. */
export class Alphabet {
  private ids = new Map<string, number>();
  readonly classes: number[][] = [];
  constructor(private glyphs: (symbol: string) => number[]) {}
  id(symbol: string): number {
    let i = this.ids.get(symbol);
    if (i === undefined) {
      const g = this.glyphs(symbol), same = [...g].sort((a, b) => a - b).join(); // " and “ are one group
      if (!g.length) throw new Error(`This font has no letter for “${[...symbol][0]}”`);
      i = this.ids.get(same) ?? this.classes.push(g);
      this.ids.set(same, i).set(symbol, i);
    }
    return i;
  }
}

/** Letters that are being hidden: all of them, the lookup that hides one, and the same as pairs of glyphs. */
export interface Cover { on: number[]; hide: number; over(glyphs: number[]): [from: number, to: number][] }

/** What the parts use to describe themselves. It keeps the order, the shared helpers and the colours straight. */
export class Writer {
  readonly g: Glyphs;
  readonly rules = new Rules();
  readonly paints: Paint[] = [];
  readonly palette: string[];
  /** Ties whole lines together while typing. Needed by parts that read a line from its start, like code colours. */
  wholeLines = false;

  private slots = 0;
  private hidden = { key: 0, phrase: 0 };
  private pictures = new Map<string, number>();
  private covers: Under[] = [];
  private loose: Loose = { spare: [], under: {} };
  /** What earlier parts have hidden, and the form it has while this one goes over it. */
  private passed: [under: Under, form: Form][] = [];
  /** Which forms hidden letters have by now, and what covers them in the end. `early` are the pictures that are there already. */
  private dark = new Map<Under, { width: Width; look: Dark; spare: Loose["spare"]; early: number[] }>();
  private phrases = new Map<string, "whole" | "open">();
  private names = new Set<string>();
  private first = new Set<string>();
  private inside = new Set<string>();
  private spacing: Words[] = [];
  private spacingEnds: Words[] = [];
  private pairs;
  private gaps;
  private nexts;
  private lock;
  private unlock;

  /** `inks` are colors that keep their place in the palette, for parts that can change theirs later. */
  constructor(readonly info: BaseInfo, private readonly inks: string[] = []) {
    this.palette = [...inks];
    this.g = new Glyphs(info);
    const g = this.g;
    this.lock = [single([...g.move("p", "k"), ...g.move("f", "kf")])];
    this.unlock = [single([...g.move("k", "p"), ...g.move("kf", "f")])];
    // Mark the last letter of every word, so a rule for "ass" can tell it from "assess" even at the very end of the text.
    const w = g.some(info.word, "p"), end = this.to("p", "f");
    this.rules.step(CONTEXT, [chain(times(BLOCK - 1, w), [w], [], [[0, this.rules.helper("block", CONTEXT, () => [...this.inLabel(w), chain([], [w], [], [[0, end]])])]]), chain([], [w], [w]), chain([], [w], [], [[0, end]])]);
    this.pairs = this.rules.step(CONTEXT);
    this.gaps = this.rules.step(CONTEXT);
    this.nexts = this.rules.step(CONTEXT);
  }

  /**
   * A word can be too long to be one: a raw transaction, a gene, the digits of pi. Then a letter gets the mark for the end of a word after every 64 or so,
   * and a browser can wrap it piece by piece. But never in the middle of the "Password" in "trustStorePassword", or nobody would see that label any more.
   * Inside a word a label starts with a capital, after a small letter or a digit. So these say where the word has to go on: at such a capital, at the
   * letter after it when a label starts like that, and at any three letters that come together in a label.
   */
  private inLabel(w: number[]): Words[] {
    const { g } = this, capital = (c: string) => c !== c.toLowerCase(), letters = [...this.info.word], after = [1], acts: Act[] = [];
    const a = new Alphabet((s) => g.some(s === "#" ? "0123456789" : g.alike(s), "p")), first = new Alphabet((s) => g.some(g.alike(s).filter(capital), "p")), second = new Alphabet((s) => g.some(g.alike(s), "p"));
    const words = [...new Set(LABELS.flatMap((x) => x.split(/[^a-z\d#]+/)).flatMap((x) => [x, `${x}##`]))], three = new Set(words.flatMap((x) => [...x].slice(2).map((_, i) => x.slice(i, i + 3)))), two = new Set(words.filter((x) => /^[a-z]{2}/.test(x)).map((x) => x.slice(0, 2)));
    const middle = [...three].map(([x, y, z]): Rule => ({ before: [a.id(x), a.id(y)], seq: [a.id(z)], after, acts })), start = [...two].map(([x, y]): Rule => ({ before: [first.id(x)], seq: [second.id(y)], after, acts }));
    return [chain([g.some(letters.filter((c) => !capital(c)), "p")], [g.some(letters.filter(capital), "p")], [w]), ...classRules(a.classes, middle, { back: a.classes, ahead: [w] }), ...classRules(second.classes, start, { back: first.classes, ahead: [w] })];
  }

  // ---- groups of glyphs

  /** Letters and digits in every form they can take. */
  get wordAnyForm(): number[] {
    return (this.words ??= this.g.some(this.info.word, ...(Object.keys(this.info.blocks) as Form[])));
  }
  private words?: number[];
  get letters() { return [...this.info.word].filter((c) => !/\p{N}/u.test(c)).join(""); }
  live(chars: Iterable<string>) { return this.g.some(chars, "p", "f"); }
  /** Letters the font has but the rules have no copies of: Cyrillic, ± and so on. They can be hidden, but not marked. */
  get others(): number[] { return (this.rest ??= Array.from({ length: this.info.blocks.p - 1 }, (_, i) => i + 1)); }
  private rest?: number[];

  // ---- shared helpers

  to(from: Form, to: Form) { return this.rules.helper(`${from}>${to}`, SWAP, () => [single(this.g.move(from, to))]); }
  /** Turn any live character into one form. */
  mark(form: Form) { return this.rules.helper(`mark ${form}`, SWAP, () => [single([...this.g.move("p", form), ...this.g.move("f", form)])]); }
  /** Do the same thing to the next `n` characters. */
  each(n: number, lookup: number) {
    return this.rules.helper(`each ${n} ${lookup} ${this.g.through}`, CONTEXT, () => [
      chain([], times(n, this.g.all("p", "f")), [], Array.from({ length: n }, (_, i): Act => [i, lookup])),
    ]);
  }

  /** So many letters in a row that they are no word. As one block they are tied to each other and not to what comes next. Without this, 50,000 letters would hold up a page for a minute. */
  block(letters: number[], acts: Act[] = []) { return chain([], times(BLOCK, letters), [], acts); }

  /**
   * "In the middle of a word: move on." That ties each letter to the one before, so a block has to come first wherever another one has just ended.
   * There the letter before wears the mark for the end of a word, although the word goes on. `first` are rules for the start of a word that long, and
   * `act` is what happens to each of the letters. With `ahead`, only the first letter moves on, as long as so many of those come after it.
   */
  within(before: number[], letters: number[], { block = letters, ahead = undefined as number[] | undefined, first = [] as Words[], act = undefined as number | undefined } = {}): Words[] {
    const ends = new Set(this.g.some(this.info.word, "f")), rest = before.filter((x) => ends.has(x)), one: Act[] = act === undefined ? [] : [[0, act]];
    const long = ahead ? chain([], [letters], times(BLOCK - 1, ahead), one) : chain([], [letters, ...times(BLOCK - 1, block)], [], act === undefined ? [] : [[0, this.each(BLOCK, act)]]);
    return [chain([before.filter((x) => !ends.has(x))], [letters], [], one), ...first, long, chain([rest], [letters], [], one)];
  }

  // ---- colours and shapes

  colour(hex: string): number {
    let i = this.palette.indexOf(hex, this.inks.length);
    if (i < 0) i = this.palette.push(hex) - 1;
    return i;
  }

  /** Take an unused set of letters and paint it. */
  slot(look: Look, hex: string): Form {
    if (this.slots >= this.info.slots) throw new Error("Too many kinds of mark in one font");
    const form = `s${this.slots++}` as Form, { marks, blocks } = this.info;
    if (look === "plain") return form;
    const { ink } = this.loose, c = ink ?? this.colour(hex), onTop = look !== "highlight" ? 0 : ink === undefined ? this.colour(readableOn(hex)) : ink + 1;
    for (let i = 0; i < this.g.count; i++) {
      const letter = blocks.p + i;
      const layers: Paint["layers"] =
        look === "ink" ? [[letter, c]]
        : look === "highlight" ? [[marks.box[i], c], [letter, onTop]]
        : [[marks[look === "wave" ? "wave" : look === "thin" ? "thin" : "line"][i], c], [letter, TEXT]];
      this.paints.push({ glyph: blocks[form] + i, layers });
    }
    return form;
  }

  /** Paint the digits that carry a comma like the letters in `form`. */
  commas(form: Form, spare: "d0" | "d1" | "d2"): number {
    const { digits, mono, blocks } = this.info, all = [..."0123456789"];
    if (!mono) return this.rules.helper(`commas ${form}`, SPLIT, () => [multiple(all.map((d, i) => [digits.dc + i, [this.g.at(d, form), this.g.at(",", form)]]))]);
    // Here the comma sits inside the width of its digit. The copies that were used for counting are just as wide, and free by now.
    const ink = this.paints.find((p) => p.glyph === blocks[form])!.layers[0][1];
    return this.rules.helper(`commas ${form}`, SWAP, () => {
      for (const i of all.keys()) this.paints.push({ glyph: digits[spare] + i, layers: [[digits.dc + i, ink]] });
      return [single(all.map((_, i) => [digits.dc + i, digits[spare] + i]))];
    });
  }

  private fade(): number[] {
    const n = this.info.blur.levels, full = 0.86;
    let before = 0;
    return Array.from({ length: n }, (_, k) => {
      const now = (full * (k + 1)) / n, a = 1 - (1 - now) / (1 - before);
      before = now;
      return this.colour(GREY + Math.round(255 * a).toString(16).padStart(2, "0"));
    });
  }

  /** A form for letters on their way to a cover. */
  private free(under: Under): Form {
    const form = `h${this.covers.push(under) - 1}` as Form;
    if (this.info.blocks[form] === undefined) throw new Error("Too many covers in one part");
    return form;
  }

  /**
   * Start hiding. Rules can spread a cover from letter to letter, and two covers in one part never get mixed up. Until every part is done the
   * letters stay letters, without a shape. The font has no copies of the `others`, so those get their picture right away.
   *
   * What an earlier part has hidden can belong to this as well, but it keeps the cover it has. Or a part would still show after you switch it off,
   * and in a hidden phrase the wider cover of one of your own words would give it away.
   */
  cover(look: Dark, others: number[] = [], width: Width = "key"): Cover {
    const { g } = this, { blocks } = this.info;
    if (!this.covers.length) this.passed = g.through ? [...this.dark.keys()].map((u): [Under, Form] => [u, this.free(u)]) : [];
    const under = this.loose.under[width] ?? ((look === "bar" ? "r" : "b") + (width === "phrase" ? "s" : "") as Under), form = this.free(under), glyph = others.length ? this.picture(width, look, true) : 0;
    const known = this.dark.get(under) ?? { width, look, spare: this.loose.spare, early: [] };
    if (glyph) known.early.push(glyph);
    this.dark.set(under, known);
    const hidden = new Set<Form>(UNDER.flatMap((u): Form[] => [u, `${u}f`])), from = (Object.keys(blocks) as Form[]).filter((f) => !/^(k|kf|h\d)$/.test(f) && !hidden.has(f)), goesTo = new Map(this.passed.flatMap(([u, to]) => [u, `${u}f` as Form].map((f): [number, number] => [blocks[f], blocks[to]])));
    return {
      on: [...g.all(form, ...this.passed.map(([, to]) => to)), ...(glyph ? [glyph] : [])],
      hide: this.rules.helper(`hide ${form} ${glyph} ${this.passed.join()}`, SWAP, () => [...from.map((f) => single(g.move(f, form))), ...this.pass(), ...(glyph ? [single(others.map((x) => [x, glyph]))] : [])]),
      over: (glyphs) => glyphs.map((x) => { const i = g.place(x); return [x, (goesTo.get(x - i) ?? blocks[form]) + i]; }),
    };
  }
  private pass() { return this.passed.flatMap(([u, to]) => [single(this.g.move(u, to)), single(this.g.move(`${u}f`, to))]); }

  /** A part is done hiding. All that matters from here on is which look its letters have, and where words end. */
  private settle() {
    if (!this.covers.length) return;
    const { g } = this, letters = [...new Set(this.covers)].flatMap((under) => [...this.info.word].map((c) => g.at(c, under)));
    this.rules.step(SWAP, this.covers.map((under, i) => single(g.move(`h${i}`, under))));
    this.rules.step(CONTEXT, [chain([], [letters], [this.wordAnyForm]), chain([], [letters], [], [[0, this.rules.helper("hidden end", SWAP, () => UNDER.map((under) => single(g.move(under, `${under}f`))))]])]);
    this.covers = [];
    g.through = true;
  }

  /** Every part that hides is done, so no rule has to read those letters any more. Now they all turn into the same picture. */
  coverUp() {
    const { g } = this, dark = [...this.dark], turn = (from: number[], width: Width, look: Dark) => single(from.map((x) => [x, this.picture(width, look)]));
    g.through = false;
    if (!dark.length) return;
    for (const [under, { width, spare, early }] of dark) for (const { look, tag } of spare) if (isDark(look)) this.rules.onlyWhen(tag, 0, SWAP, [turn([...g.all(under, `${under}f`), ...early], width, look)]);
    this.rules.step(SWAP, dark.map(([under, { width, look }]) => turn(g.all(under, `${under}f`), width, look)));
  }

  /** The picture that covers a character. It is the same for every one, so it says nothing about what is under it. There are only a few, and `own` asks for one that no other rule uses. */
  private picture(width: Width, look: Dark, own = false): number {
    const old = this.pictures.get(width + look), { smudge, glyphs } = this.info.covers[width];
    if (!own && old !== undefined) return old;
    const glyph = glyphs[this.hidden[width]++];
    if (glyph === undefined) throw new Error("Too many hidden parts in one font");
    if (look === "blur") {
      const fade = this.fade();
      this.paints.push({ glyph, layers: smudge.map((g, k) => [g, fade[k]]) });
    }
    if (!own) this.pictures.set(width + look, glyph);
    return glyph;
  }

  private blurPainted = false;
  /** What picked letters turn into. The looks that a font feature can switch to come first: the one that is on takes all the letters, and nothing is left for the usual one. */
  finish(look: Look, hex: string): Finish[] {
    return [...this.loose.spare.map(({ look: other, tag }) => ({ tag, map: this.wear(other, hex) })), { map: this.wear(look, hex) }];
  }
  /** Where picked letters end up for a given look. The blur has a shape for each letter, so it is only for words that are rude and not secret. */
  private wear(look: Look, hex: string): [number, number][] {
    if (!isDark(look)) return this.g.move("t", this.slot(look, hex));
    const { blur, blocks } = this.info, cover = this.picture("key", look);
    if (look === "blur" && !this.blurPainted) {
      const fade = this.fade();
      blur.layers.forEach((ls, i) => this.paints.push({ glyph: blur.at + i, layers: ls.map((g, k) => [g, fade[k]]) }));
      this.blurPainted = true;
    }
    return [...this.info.chars].map((ch, i) => {
      const at = look === "blur" ? blur.chars.indexOf(ch) : -1;
      return [blocks.t + i, at >= 0 ? blur.at + at : /\s/.test(ch) && look === "blur" ? blocks.p + i : cover];
    });
  }

  // ---- parts

  /** Everything `write` adds can be switched off by the reader with font feature `tag`. */
  part(tag: string, label: number, write: () => void, loose: Loose = { spare: [], under: {} }) {
    this.loose = loose;
    this.rules.onlyWhen(tag, label, SWAP, this.lock);
    write();
    this.settle();
    this.rules.step(SWAP, this.unlock);
  }

  /** "Not at the start of a word: move on." Goes first in a list so that rules only start where words start. */
  midWord(alsoAfter = "", first: Words[] = []): Words[] { return this.within([...this.wordAnyForm, ...this.g.some(alsoAfter, "p")], this.live(this.info.word), { first }); }

  private alphabet(exact: boolean) {
    return new Alphabet((s) => this.g.some(this.g.alike(s[0], exact), s.length > 1 ? "f" : "p"));
  }

  /** A phrase as symbols: "x" for a letter inside a word, "x$" for the last letter of one. `open` means the word may go on. */
  private spell(text: string, open: boolean, a: Alphabet): number[] {
    const c = [...text];
    return c.map((ch, i) => a.id(isWord(ch) && (i + 1 < c.length ? !isWord(c[i + 1]) : !open) ? ch + "$" : ch));
  }

  static tidy(text: string): string {
    return [...text.normalize("NFC")].map((c) => (c === "\u00a0" ? " " : c === "’" || c === "‘" ? "'" : c === "“" || c === "”" ? '"' : c)).join("");
  }
  private static fold(text: string) { return [...text].map((c) => (c.toLowerCase().length === 1 ? c.toLowerCase() : c)).join(""); }
  /** Longest first, so "a as" is tried before "a a*". The star is not a letter. */
  private static longestFirst<T>(list: T[], of: (x: T) => string) {
    const size = (x: T) => of(x).replace(/([^\\])\*$/, "$1").length, star = (x: T) => (/[^\\]\*$/.test(of(x)) ? 1 : 0);
    return [...list].sort((x, y) => size(y) - size(x) || star(x) - star(y) || (of(x) < of(y) ? -1 : of(x) > of(y) ? 1 : 0));
  }

  /** Can a rule be written for this? It has to fit, and the font needs its letters. A star at the end doesn't count. */
  static fits(entry: string, info: BaseInfo): boolean {
    const text = Writer.fold(Writer.tidy(entry)).trim().replace(/([^\\])\*$/, "$1").replace(/\\\*$/, "*");
    return text.length <= LONGEST && [...text].every((c) => info.chars.includes(c));
  }

  /**
   * Mark every one of these words and phrases. A star at the end means "and anything the word goes on with"; \\* is a real star.
   * With `shared`, a word can belong to two phrases at once, as in "red car park" for "red car" and "car park". That takes a rule for every word.
   */
  list(entries: string[], finish: Finish[], { exact = false, leave = [] as string[], names = [] as string[], shared = false } = {}) {
    const a = this.alphabet(exact), done: Form[] = ["t", ...(shared ? this.passed.map(([, to]) => to) : [])], marked = new Alphabet((s) => this.g.some(this.g.alike(s, exact), ...done)), pick = shared ? this.rules.helper("pick", SWAP, () => [single(this.g.move("p", "t")), single(this.g.move("f", "t")), ...this.pass()]) : this.mark("t"), rules: Rule[] = [], endless: Rule[] = [];
    const add = (text: string, open: boolean, acts: (n: number) => Act[]) => {
      const seq = this.spell(text, open, a), before = shared ? [...text].map((c) => marked.id(c)) : [];
      let at = 0;
      for (const { length: n } of shared ? text.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]/gu)! : [text]) {
        const rest = seq.slice(at), rule: Rule = { before: before.slice(0, at), seq: rest, acts: acts(n) };
        rules.push({ ...rule, peek: rest.length - n });
        if (open && /^[\p{L}\p{N}]+$/u.test(text.slice(at))) endless.push({ ...rule, after: times(BLOCK - rest.length, 1) }); // before a block swallows it
        at += n;
      }
    };
    const clean = new Set(entries.map((e) => (exact ? Writer.tidy(e) : Writer.fold(Writer.tidy(e))).trim()).filter((e) => e && e !== "*"));
    const spare = new Set(leave.map((e) => Writer.fold(e)));
    let open = false;
    for (const e of Writer.longestFirst([...clean, ...spare], (x) => x)) {
      const goesOn = /[^\\]\*$/.test(e), text = goesOn ? e.slice(0, -1) : e.replace(/\\\*$/, "*");
      if (text.length > LONGEST) throw new Error(`A phrase is longer than ${LONGEST} letters`);
      const acts = (n: number): Act[] => (spare.has(e) ? [] : [[0, this.each(n, pick)]]);
      add(text, false, acts);
      if (goesOn) { add(text, true, acts); open = true; }
      this.tie([text], goesOn);
    }
    if (!rules.length) return;
    // The longest word first: "synergies" from "synergies now" before the one that "synerg*" starts with.
    if (shared) rules.sort((x, y) => y.seq.length - y.peek! - (x.seq.length - x.peek!));
    const asNames = names.map((n) => chain([], [...n].map((c, i) => this.g.some([c], i + 1 < n.length ? "p" : "f"))));
    const picked = new Set(shared ? this.g.all(...done) : []), joined = chain([this.wordAnyForm.filter((x) => !picked.has(x))], [this.g.some("-", "p")]); // "-delete" is an option, "pre-delete" is not
    const back = shared ? { back: marked.classes } : {};
    this.rules.step(CONTEXT, [...this.midWord("", classRules(a.classes, endless, { ...back, ahead: [this.live(this.info.word)] })), joined, ...asNames, ...classRules(a.classes, rules, back)]);
    if (open) this.rules.step(CONTEXT, [chain([this.g.some(this.info.word, ...done)], [this.live(this.info.word)], [], [[0, pick]])]);
    for (const { tag, map } of finish) if (tag) this.rules.onlyWhen(tag, 0, SWAP, [single(map)]); else this.rules.step(SWAP, [single(map)]);
  }

  /** Show other letters than the ones typed. `exact` pairs only count with the same capitals. The same text on both sides means "leave this one alone". */
  correct(pairs: [typed: string, shown: string][], exact: [typed: string, shown: string][], look: Look, hex: string) {
    const { g } = this, form = this.slot(look, hex), word = this.info.word, only = (list: [number, number][], from: Form) => { const w = new Set(g.some(word, from)); return list.filter(([x]) => w.has(x)); };
    // Put aside any word that runs on into a web address, file name or code: "youtube" in "youtube.com", "recieve" in "recieve(x)". And all of a text so long and solid that it has gaps in it.
    const last = only(g.move("f", "kf"), "f"), aside = this.to("f", "kf");
    if (!this.wholeLines) this.rules.step(CONTEXT, this.gapsIn(Array.from({ length: BLOCK - 2 }, (_, i): Act => [i, aside])));
    this.rules.step(BACKWARDS, [
      backwards(last, [g.some("(", "p")]), backwards(last, [g.some("./_@=&-\\", "p"), this.wordAnyForm]),
      backwards(only(g.move("p", "t"), "p"), [g.some(word, "t", "kf")]),
    ]);
    this.swapText(pairs, form, ADDRESS, false);
    const code = "=<>+-*/%&|!?:;)]}^~", i = [g.some("i", "f")], space = g.some(SPACE, "p");
    this.swapText(exact, form, ADDRESS + "-", true, [
      chain([], i, [space, g.some(code, "p")]), // "i = 0" is code
      chain([], i, [space], [[0, this.put("I", form)]]),
    ]);
    this.notice(code);
    this.rules.step(SWAP, [single([...g.move("t", "p"), ...g.move("kf", "f")])]);
    for (const { look, tag } of this.loose.spare) this.rules.onlyWhen(tag, 0, SWAP, [single(g.move(form, this.slot(look, hex)))]);
  }

  /** `notAfter`: signs that mean this is a web address, file name, handle, option or code. */
  private swapText(pairs: [string, string][], form: Form, notAfter: string, exact: boolean, last: Words[] = []) {
    const a = this.alphabet(exact), rules: Rule[] = [], seen = new Set<string>();
    for (const [rawTyped, shown] of Writer.longestFirst(pairs, (p) => p[0])) {
      const star = rawTyped.endsWith("*"), tidy = Writer.tidy(star ? rawTyped.slice(0, -1) : rawTyped), typed = exact ? tidy : Writer.fold(tidy), same = rawTyped === shown;
      if (seen.has(typed + star)) continue;
      seen.add(typed + star);
      const acts = same ? [] : this.rewrite(typed, star ? shown.slice(0, -1) : shown, form);
      rules.push({ seq: this.spell(typed, star, a), acts });
      if (star && same) rules.push({ seq: this.spell(typed, false, a), acts }); // "a one*" also means "a one"
      this.tie([typed], star);
    }
    this.rules.step(CONTEXT, [...this.midWord(notAfter), ...classRules(a.classes, rules), ...last]);
  }

  /** Show letter `y` here, as a capital if a capital was typed. */
  private put(y: string, form: Form) {
    const upper = (c: string) => c !== c.toLowerCase();
    return this.rules.helper(`put ${form} ${y}`, SWAP, () => [single((["p", "f"] as Form[]).flatMap((f) => [...this.info.chars].map((c): [number, number] => {
      const to = !upper(y) && upper(c) && y.toUpperCase().length === 1 && this.g.has(y.toUpperCase()) ? y.toUpperCase() : y;
      return [this.g.at(c, f), this.g.at(to, form)];
    })))]);
  }

  private rewrite(typed: string, shown: string, form: Form): Act[] {
    const upper = (c: string) => c !== c.toLowerCase(), same = (x: string, y: string) => x === y;
    const n = typed.length;
    let head = 0, end = 0;
    while (head < n && head < shown.length && same(typed[head], shown[head])) head++;
    while (end < n - head && end < shown.length - head && same(typed[n - 1 - end], shown[shown.length - 1 - end])) end++;
    let middle = n - head - end, want = shown.slice(head, shown.length - end);
    // New letters copy the case of the letter they hang on. Right after a first capital that would be wrong, so take in one more letter.
    if (!middle && want && end && (head === 0 || (head === 1 && /\p{L}/u.test(want[0]) && isWord(typed[1])))) {
      want += shown[shown.length - end];
      end--;
      middle = 1;
    }
    // Underline the words that change, not the ones that only helped to spot the slip.
    const touched = middle && want ? Array.from({ length: middle }, (_, i) => head + i) : [Math.max(0, head - 1)];
    const inWord = (i: number) => i >= 0 && i < n && (isWord(typed[i]) || typed[i] === "'"), show = new Set(touched);
    for (const t of touched) if (inWord(t)) {
      for (let i = t; inWord(i); i--) show.add(i);
      for (let i = t; inWord(i); i++) show.add(i);
    }
    const keep = this.mark(form);
    const add = (s: string, follow: boolean) => this.rules.helper(`add ${form} ${follow} ${s}`, SPLIT, () => [multiple([...this.info.chars].map((c) => [
      this.g.at(c, form), [this.g.at(c, form), ...[...s].map((y) => this.g.at(follow && upper(c) ? y.toUpperCase() : y, form))],
    ]))]);
    const acts: Act[] = [];
    for (let i = n - 1; i >= 0; i--) {
      const k = i - head;
      if (k < 0 || k >= middle) {
        if (show.has(i)) acts.push([i, keep]);
        if (!middle && want && k === -1) acts.push([i, add(want, head > 1)]);
      } else if (k < want.length) {
        acts.push([i, this.put(want[k], form)]);
        if (k === middle - 1 && want.length > middle) acts.push([i, add(want.slice(middle), true)]);
      } else acts.push([i, this.rules.helper("nil", SWAP, () => [single(this.g.all("p", "f").map((x) => [x, this.info.nil]))])]);
    }
    return acts;
  }

  // ---- typing
  // While someone types, a browser keeps the letters it has already shaped and shapes only the stretch around the change. It cuts that
  // stretch where no rule has matched across. So every rule here has company: rules that do nothing, but tie together the text it reads,
  // even while that text is still unfinished. Tied stretches are slow to wrap, so tie as little as will do. test/typing.test.ts checks this.

  /** Tie the spaces between these characters. No `after` means anything at all. */
  keepTogether(before: string, after?: string) {
    const b = this.live(before), space = this.g.some(SPACE, "p");
    this.spacing.push(chain([b], [space], [after === undefined ? this.anything : this.live(after)]));
    // The space must already be tied down before the next letter is there, or that letter arrives alone.
    this.spacingEnds.push(chain([b], [space]));
  }

  /** Tie the words of these phrases. `open` means the last word may go on. */
  tie(phrases: Iterable<string>, open = false) { for (const p of phrases) { const k = Writer.fold(p); if (open || !this.phrases.has(k)) this.phrases.set(k, open ? "open" : "whole"); } }

  /** Tie whatever comes after these words or phrases. A # is any digit. */
  anyAfter(words: Iterable<string>) { for (const w of words) this.names.add(Writer.fold(w)); }

  /** Tie words that start with one of `first`, or have one of `inside` in them, to the word before, which may still change. */
  notice(first: string, inside = "") { for (const c of first) this.first.add(c); for (const c of inside) this.inside.add(c); }

  /** Fill in the first steps, which need to know every phrase, and tidy up the working copies at the end. */
  done() {
    const g = this.g, solid = this.wholeLines ? [...g.all("p", "f"), ...this.others] : this.anything;
    if (!this.wholeLines) this.pairs.subs.push(...this.gapsIn());
    if (this.wholeLines) this.pairs.subs.push(chain([], [solid], [solid]));
    else {
      const ends = g.some(this.info.word, "f"), without = (out: number[]) => { const no = new Set(out); return solid.filter((x) => !no.has(x)); };
      this.pairs.subs.push(this.block(this.others), chain([], [without(ends)], [solid]), chain([], [ends], [without(this.live(this.info.word))]));
      this.tieAhead();
      this.tieBack();
    }
    // Where a word or a line may be split, the last letter stays a copy, which looks the same. Browsers would tie the plain one to the next letter again, to kern the two.
    if (!this.wholeLines) this.rules.step(CONTEXT, [chain(times(BLOCK - 1, g.some(this.info.word, "p")), [g.some(this.info.word, "f")], [], [[0, this.to("f", "kf")]]), ...this.gapsIn([[BLOCK - 3, this.to("p", "k")]])]);
    this.rules.step(SWAP, [single([...g.move("f", "p"), ...g.move("t", "p")])]);
  }

  /**
   * In minified code and long web addresses everything hangs together, and then every line that wraps costs as much as the whole text. So leave a gap after a sign now and then.
   * Best is one between two things, as in {"a":1,"b":2}. The worst ones stand between a name and its value: when someone changes the name, the value has to notice.
   * Letters and digits have no such place. There the gap comes where a block ends. Each step that uses these rules finds the same gaps, and `acts` is what it does to the text before one.
   */
  private gapsIn(acts: Act[] = []): Words[] {
    const { g } = this, signs = [...this.ink].filter((c) => !isWord(c)).join("");
    let run = this.anything;
    return [chain([], times(BLOCK - 2, g.some(this.info.word, "p")), [this.live(this.info.word)]), ...["}]);,{[(<", signs.replace(/[:="'>\\`]/g, ""), signs].map((ends) => { // the first rule: still in the middle of a block
      const last = g.some(ends, "p"), no = new Set(last), rule = chain([], [...times(BLOCK - 3, run), last], [], acts);
      run = run.filter((x) => !no.has(x));
      return rule;
    })];
  }

  /** Everything but spaces. */
  get ink() { return this.info.chars.replace(/\s/g, ""); }
  private get anything() { return [...this.live(this.ink), ...this.others]; }

  /** The next word is still to come. */
  private tieAhead() {
    const g = this.g, space = g.some(SPACE, "p"), plain = () => new Alphabet((s) => this.live(g.alike(s))), solid = this.anything;
    this.pairs.subs.push(...this.spacing, chain([space], [space], [this.anything]), chain([space], [space]), ...this.spacingEnds);

    // Both lists below start at the first letter of a word.
    const midWord = this.midWord();
    if (this.names.size) {
      const a = new Alphabet((s) => this.live(s === "#" ? "0123456789" : g.alike(s))), names = Writer.longestFirst([...this.names], (x) => x).map((n) => [...n, " "].map((c) => a.id(c)));
      this.gaps.subs.push(...midWord, ...classRules(a.classes, names.flatMap((seq): Rule[] => [{ seq, after: [1], acts: [] }, { seq, acts: [] }]), { ahead: [solid] }));
    }

    const parts = new Set<string>();
    for (const p of this.phrases.keys()) for (let j = 1; j < p.length; j++) {
      if (isWord(p[j]) && isWord(p[j - 1])) continue;
      let s = j - 1;
      while (s > 0 && !isWord(p[s])) s--;
      while (s > 0 && isWord(p[s]) && isWord(p[s - 1])) s--;
      const part = p.slice(s, j + 1);
      if (part.includes(" ")) parts.add(part); // without a space in it, it is tied together already
    }
    if (parts.size) {
      const a = plain(), rules = Writer.longestFirst([...parts], (x) => x).map((p): Rule => ({ seq: [...p].map((c) => a.id(c)), peek: p.length - 1, acts: [] }));
      this.gaps.subs.push(...midWord, ...classRules(a.classes, rules));
    }
  }

  /** The word before may still change: when "pasword is" is fixed to "password is", the "is" that is already there has to notice. */
  private tieBack() {
    // By this step the last letter of each word is marked, so look for both forms.
    const g = this.g, space = g.some(SPACE, "p"), ink = this.live(this.ink), a = this.alphabet(false), seqs: number[][] = [];
    const later = new Map<string, "whole" | "open">();
    for (const [p, end] of this.phrases) p.split(" ").forEach((word, i, all) => { if (i && word) later.set(word, i === all.length - 1 && end === "open" ? end : later.get(word) ?? "whole"); });
    for (const word of Writer.longestFirst([...later.keys()], (x) => x)) {
      seqs.push(this.spell(word, false, a));
      if (later.get(word) === "open") seqs.push(this.spell(word, true, a));
    }
    for (const c of this.first) seqs.push([a.id(c)], ...(isWord(c) ? [[a.id(c + "$")]] : []));
    this.nexts.subs.push(...classRules(a.classes, seqs.flatMap((seq) => [[1, 2], [2]].map((before): Rule => ({ before, seq, peek: seq.length - 1, acts: [] }))), { back: [ink, space] }));
    if (this.inside.size) {
      const letters = this.live(this.letters + "-_"), rest = ink.filter((x) => !letters.includes(x));
      const rules = Array.from({ length: 24 }, (_, n) => [[1, 3], [2, 3], [3]].map((start): Rule => ({ before: [...start, ...new Array<number>(n + 1).fill(1)], seq: [1], acts: [] }))).flat();
      this.nexts.subs.push(...classRules([this.live(this.inside)], rules, { back: [letters, rest, space] }));
    }
  }
}
