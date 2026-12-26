import { readFileSync } from "node:fs";
import * as hb from "harfbuzzjs";
import { openBase, type Base } from "../src/engine/build";
import { readTables, TEXT } from "../src/engine/file";
import type { BaseInfo } from "../src/engine/glyphs";

export function loadBase(kind: "sans" | "mono"): Base {
  return openBase(new Uint8Array(readFileSync(`src/base/${kind}.ttf`)), JSON.parse(readFileSync(`src/base/${kind}.json`, "utf8")) as BaseInfo, readFileSync("public/OFL.txt", "utf8"));
}

/** What each glyph number means, in words a person can read. */
export function namer(info: BaseInfo): (g: number) => { ch: string; as: string } {
  const chars = [...info.chars], n = chars.length, blur = [...info.blur.chars];
  return (g) => {
    for (const [as, at] of Object.entries(info.blocks)) if (g >= at && g < at + n) return { ch: chars[g - at], as };
    if (g >= info.blur.at && g < info.blur.at + blur.length) return { ch: blur[g - info.blur.at], as: "blur" };
    if (Object.values(info.covers).some((c) => c.glyphs.includes(g))) return { ch: "▒", as: "hide" };
    if (g === info.nil) return { ch: "", as: "nil" };
    for (const [as, at] of Object.entries(info.digits)) if (g >= at && g < at + 10) return { ch: `${g - at},`, as }; // the working copies only ever show up as digits with a comma in color
    return { ch: "?", as: `glyph ${g}` };
  };
}

export interface Seen { ch: string; as: string; at: number; glyph: number }

export function shaper(font: Uint8Array, info: BaseInfo) {
  const f = new hb.Font(new hb.Face(new hb.Blob(font))), name = namer(info);
  return (text: string, features = ""): Seen[] => {
    const b = new hb.Buffer();
    b.addText(text);
    b.guessSegmentProperties();
    hb.shape(f, b, features ? features.split(",").map((x) => hb.Feature.fromString(x)!) : undefined);
    const out = b.getGlyphInfos().map((g) => ({ ...name(g.codepoint), at: g.cluster, glyph: g.codepoint }));
    // Geist joins some letters into one shape of its own ("tt", "--"). Read those as the text they stand for.
    return out.map((g, i) => (g.ch !== "?" || !g.as.startsWith("glyph") ? g : { ...g, ch: out[i - 1]?.at === g.at ? "" : text.slice(g.at, out.slice(i).find((x) => x.at !== g.at)?.at) }));
  };
}

/** The layers a font paints a glyph with, from the back to the front: a shape, and the number of its color. */
export function layersOf(font: Uint8Array): (glyph: number) => [shape: number, colour: number][] {
  const { data } = readTables(font).get("COLR") ?? { data: new Uint8Array(14) }, view = new DataView(data.buffer, data.byteOffset, data.byteLength), out = new Map<number, [number, number][]>();
  for (let i = 0, at = view.getUint32(4); i < view.getUint16(2); i++, at += 6) {
    const [glyph, first, n] = [0, 2, 4].map((k) => view.getUint16(at + k));
    out.set(glyph, Array.from({ length: n }, (_, k) => view.getUint32(8) + 4 * (first + k)).map((x) => [view.getUint16(x), view.getUint16(x + 2)]));
  }
  return (glyph) => out.get(glyph) ?? [];
}

/** How far a glyph reaches, by what the font says itself. Nothing for one that is empty. */
export function boxOf(font: Uint8Array): (glyph: number) => [left: number, bottom: number, right: number, top: number] | undefined {
  const [head, loca, glyf] = ["head", "loca", "glyf"].map((tag) => { const { data } = readTables(font).get(tag)!; return new DataView(data.buffer, data.byteOffset, data.byteLength); });
  const start = (g: number) => (head.getInt16(50) ? loca.getUint32(4 * g) : 2 * loca.getUint16(2 * g));
  return (g) => (start(g) === start(g + 1) ? undefined : [glyf.getInt16(start(g) + 2), glyf.getInt16(start(g) + 4), glyf.getInt16(start(g) + 6), glyf.getInt16(start(g) + 8)]);
}

/** The colors in a font, in the order of their numbers. */
export function palette(font: Uint8Array): string[] {
  const { data } = readTables(font).get("CPAL") ?? { data: new Uint8Array(12) }, view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Array.from({ length: view.getUint16(2) }, (_, i) => `#${[2, 1, 0].map((k) => view.getUint8(view.getUint32(8) + 4 * i + k).toString(16).padStart(2, "0")).join("")}`);
}

/** The color a font paints a whole letter in. Nothing for letters in the color of the text, and for the ones with a line or a box. */
export function painter(font: Uint8Array): (glyph: number) => string | undefined {
  const layers = layersOf(font), colours = palette(font);
  return (g) => { const [first, more] = layers(g); return first && !more && first[1] !== TEXT ? colours[first[1]] : undefined; };
}

/** What a letter looks like, in a few words. Two of these are the same when the letters are, also when each font has a number of its own for that letter: a working copy, a mark or a cover. A mark says which shapes it is made of, and their colors. */
export function looker(font: Uint8Array, info: BaseInfo): (g: Seen) => string {
  const layers = layersOf(font), colours = palette(font), cover = new Map(Object.entries(info.covers).flatMap(([kind, c]) => c.glyphs.map((g): [number, string] => [g, kind])));
  return ({ ch, as, glyph }) => (as === "hide" ? `▒${cover.get(glyph)}${layers(glyph).length ? " blur" : " bar"}` : /^(p|f|k|kf)$/.test(as) ? ch : /^s\d+$/.test(as) ? `${ch}*${layers(glyph).map(([shape, c]) => `${shape} ${colours[c] ?? "text"}`).join("+")}` : `${ch}${as}${glyph}`);
}

/** The text as a reader would see it: ▒ for anything hidden, [x] around marked runs, corrected letters in place. */
export function read(glyphs: Seen[]): string {
  let out = "", open = "";
  for (const g of glyphs) {
    const mark = /^s\d+$/.test(g.as) ? g.as : "";
    if (mark !== open) { out += open ? "]" : ""; out += mark ? "[" : ""; open = mark; }
    out += g.as === "hide" || g.as === "blur" ? "▒" : g.ch;
  }
  return out + (open ? "]" : "");
}
