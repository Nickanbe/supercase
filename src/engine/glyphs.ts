/** What tools/make_base.py says about a base font. Glyphs are plain numbers. */
export interface BaseInfo {
  mono: boolean;
  upem: number;
  glyphs: number;
  /** Characters the rules can see and mark. Every block below holds one glyph per character, in this order. */
  chars: string;
  advances: number[];
  word: string;
  blocks: Record<string, number>;
  slots: number;
  marks: Record<"line" | "wave" | "thin" | "box" | "strike", number[]>;
  blur: { chars: string; at: number; levels: number; layers: number[][] };
  covers: Record<"key" | "phrase", { smudge: number[]; glyphs: number[] }>;
  nil: number;
  digits: Record<"d0" | "d1" | "d2" | "dc", number>;
  rules: {
    reserved: number;
    offsets: number[];
    features: [tag: string, lookups: number[]][];
    scripts: { tag: string; langs: { tag: string | null; features: number[] }[] }[];
    body: string;
    bytes?: Uint8Array;
  };
}

/**
 * Each character has several copies that look the same but mean different things to the rules:
 * p = plain, f = last letter of a word, k and kf = p and f while a part is switched off, t = picked for marking, s0… = marked.
 * The others have no shape at all. They are letters on their way to a cover: h0… while a part works out what to hide, and after that b and bf
 * under a blur, r and rf under a bar, with an s in the middle for the slim cover of a phrase. They still say which letter they are, so hiding one
 * thing never keeps the next part from finding another.
 */
export type Under = "b" | "r" | "bs" | "rs";
export type Form = "p" | "f" | "k" | "kf" | "t" | `s${number}` | `h${number}` | Under | `${Under}f`;
export const UNDER: Under[] = ["b", "r", "bs", "rs"];

const ALIKE = [" \u00a0", "'’‘", "\"“”", "-‐‑"];
/** Turkish has an i with a dot and one without, and their capitals cross over with ours. A letter can only be in one group, so all four are one. */
const ONE_I = "iIıİ";

export const isWord = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

export class Glyphs {
  /** Whether letters that an earlier part has hidden count as well. */
  through = false;
  private index = new Map<string, number>();
  readonly count: number;

  constructor(readonly info: BaseInfo) {
    [...info.chars].forEach((c, i) => this.index.set(c, i));
    this.count = this.index.size;
  }

  has(ch: string) { return this.index.has(ch); }
  indexOf(ch: string) { return this.index.get(ch); }

  at(ch: string, form: Form = "p"): number {
    const i = this.index.get(ch);
    if (i === undefined) throw new Error(`This font has no letter for “${ch}”`);
    return this.info.blocks[form] + i;
  }

  /** Every character that should count as this one: both cases, curly quotes, hard spaces. */
  alike(ch: string, exactCase = false): string[] {
    const group = ALIKE.find((g) => g.includes(ch)) ?? (!exactCase && ONE_I.includes(ch) ? ONE_I : undefined);
    const out = new Set(group ? [...group] : exactCase ? [ch] : [ch, ch.toLowerCase(), ch.toUpperCase()]);
    return [...out].filter((c) => this.has(c));
  }

  private copies(forms: Form[]): Form[] {
    return this.through ? forms.flatMap((f): Form[] => (f === "p" ? ["p", ...UNDER] : f === "f" ? ["f", ...UNDER.map((u): Form => `${u}f`)] : [f])) : forms;
  }

  some(chars: Iterable<string>, ...forms: Form[]): number[] {
    const list = [...chars].filter((c) => this.has(c));
    return this.copies(forms).flatMap((f) => list.map((c) => this.at(c, f)));
  }

  all(...forms: Form[]): number[] {
    return this.copies(forms).flatMap((f) => Array.from({ length: this.count }, (_, i) => this.info.blocks[f] + i));
  }

  /** Which character this is a copy of, by number. */
  place(glyph: number): number {
    const at = Object.values(this.info.blocks).find((b) => glyph >= b && glyph < b + this.count);
    if (at === undefined) throw new Error("This is not a copy of a letter");
    return glyph - at;
  }

  /** Move a whole block to another one, keeping each character where it is. */
  move(from: Form, to: Form): [number, number][] {
    const a = this.info.blocks[from], b = this.info.blocks[to];
    return Array.from({ length: this.count }, (_, i) => [a + i, b + i]);
  }
}
