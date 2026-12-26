import * as hb from "harfbuzzjs";

/** Shaped text, one entry per character: the glyphs it became, and whether the text may be split before it. */
export interface Shaped { text: string; glyphs: string[]; safe: boolean[] }

/**
 * Edits text the way Chromium does. It keeps the letters it shaped earlier, up to the last safe split before the change
 * and from the first safe split after it, and shapes only what lies between, without looking at the rest.
 * So a font whose rules reach further than its safe splits say looks right on a page and goes wrong in a text box.
 */
export function typist(font: Uint8Array) {
  const f = new hb.Font(new hb.Face(new hb.Blob(font)));
  const fresh = (text: string): Shaped => {
    const b = new hb.Buffer(), glyphs = new Array<string>(text.length).fill(""), safe = new Array<boolean>(text.length).fill(false);
    b.addText(text);
    b.guessSegmentProperties();
    hb.shape(f, b);
    for (const g of b.getGlyphInfos() as { codepoint: number; cluster: number; flags: number }[]) {
      if (!glyphs[g.cluster]) safe[g.cluster] = !(g.flags & 1);
      glyphs[g.cluster] += `${g.codepoint} `;
    }
    return { text, glyphs, safe };
  };
  const edit = (old: Shaped, text: string): Shaped => {
    const a = old.text, most = Math.min(a.length, text.length);
    let head = 0, tail = 0;
    while (head < most && a[head] === text[head]) head++;
    while (tail < most - head && a[a.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
    // The letter on each side of the change is always shaped again.
    let from = Math.max(0, head - 1), to = Math.min(a.length, a.length - tail + 1);
    while (from > 0 && !old.safe[from]) from--;
    while (to < a.length && !old.safe[to]) to++;
    const middle = fresh(text.slice(from, text.length - (a.length - to)));
    return { text, glyphs: [...old.glyphs.slice(0, from), ...middle.glyphs, ...old.glyphs.slice(to)], safe: [...old.safe.slice(0, from), ...middle.safe, ...old.safe.slice(to)] };
  };
  /** The most letters in a row that hang together. Chromium shapes all of them again for every line they wrap onto. */
  const longest = (s: Shaped) => { let most = 0, from = 0; for (let i = 1; i <= s.text.length; i++) if (i === s.text.length || s.safe[i]) { most = Math.max(most, i - from); from = i; } return most; };
  /** How wide a text is, in font units. */
  const width = (text: string) => { const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b); return b.getGlyphPositions().reduce((sum, g) => sum + g.xAdvance, 0); };
  const same = (x: Shaped, y: Shaped) => x.glyphs.length === y.glyphs.length && x.glyphs.every((g, i) => g === y.glyphs[i]);
  return { fresh, edit, same, longest, width };
}
