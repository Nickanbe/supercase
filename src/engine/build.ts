import { inkAt, lookTag, PARTS } from "../parts/index";
import { colourTables, fingerprint, nameTable, readTables, withRevision, writeFont } from "./file";
import type { BaseInfo } from "./glyphs";
import { isDark, readableOn, Writer, type Look, type Loose } from "./writer";

export interface Base { info: BaseInfo; tables: ReturnType<typeof readTables>; licence: string }

export interface Recipe {
  parts: { id: string; look?: Look; colour?: string }[];
  /** Your own words. The ones this font can't mark are left out: see `unusable`. */
  words?: string[];
  /**
   * Put every look in the font, so that it can still change. A part starts with its first look and its usual color, whatever is asked for here. A
   * font feature switches to another look (see `lookTag`), and a color is one place in the palette (see `inkAt`). Only your own words stay as asked.
   */
  everyLook?: boolean;
}

export const VERSION = "0.1";
const FIRST_LABEL = 256;
/** The forms of hidden letters in a font with every look in it, where parts can't share one. */
const APART: Record<string, Loose["under"]> = { secrets: { key: "b", phrase: "bs" }, private: { key: "r" }, own: { key: "rs" } };

/** Some hosts answer a missing file with a web page, so make sure these are letters, and that the licence every font must carry is there. */
export function openBase(ttf: Uint8Array, info: BaseInfo, licence: string): Base {
  if ([0, 1, 0, 0].some((x, i) => ttf[i] !== x) || !licence.includes("SIL OPEN FONT LICENSE")) throw new Error("Part of this page did not load properly. Reload it to try again.");
  const body = atob(info.rules.body), tables = readTables(ttf), { data } = tables.get("maxp")!;
  // The rules count on the glyph numbers in `info`, so the two files have to come from the same build.
  if (new DataView(data.buffer, data.byteOffset).getUint16(4) !== info.glyphs) throw new Error("Part of this page did not load properly. Reload it to try again.");
  info.rules.bytes = Uint8Array.from(body, (c) => c.charCodeAt(0));
  return { info, tables, licence };
}

/** Shown in font menus. "Geist" belongs to its makers, so it isn't in there. */
export const familyName = (mono: boolean) => (mono ? "Supercase Mono" : "Supercase");

/** How many of these words the font can't mark, because they are too long or have letters it doesn't know. */
export const unusable = (base: Base, words: string[]): number => words.filter((x) => !Writer.fits(x, base.info)).length;

/** A finished font file with only the chosen parts in it. Takes a few milliseconds. */
export function buildFont(base: Base, recipe: Recipe): Uint8Array<ArrayBuffer> {
  const names = new Map<number, string>();
  const words = (recipe.words ?? []).filter((x) => x.trim() && Writer.fits(x, base.info)), chosen = new Map(recipe.parts.map((p) => [p.id, p]));
  const parts = PARTS.flatMap((part, i) => {
    const c = chosen.get(part.id);
    if (!c || (part.id === "own" && !words.length)) return [];
    const free = !!recipe.everyLook && part.id !== "own", { look, colour } = free ? {} as typeof c : c;
    const loose: Loose | undefined = recipe.everyLook ? { spare: free ? part.looks.slice(1).map((x) => ({ look: x, tag: lookTag(part, x)! })) : [], ink: part.colour ? inkAt(part) : undefined, under: APART[part.id] ?? {} } : undefined;
    return [{ part, label: FIRST_LABEL + i, look: look && part.looks.includes(look) ? look : part.looks[0], colour: colour ?? part.colour ?? "#7d7d7d", loose }];
  });
  const w = new Writer(base.info, recipe.everyLook ? PARTS.flatMap((p) => { const c = parts.find((x) => x.part === p)?.colour ?? "#000000"; return [c, readableOn(c)]; }) : []);
  const write = (list: typeof parts) => {
    for (const { part, label, look, colour, loose } of list) {
      names.set(label, `Turn off: ${part.title}`);
      w.part(part.tag, label, () => part.write(w, look, colour, words), loose);
    }
  };
  // Whatever hides goes first, so that a highlight never uncovers a word you wanted hidden. Cuss words go last of those: their blur is one that no other part can read through.
  write(parts.filter((p) => isDark(p.look) && p.part.id !== "cuss"));
  write(parts.filter((p) => isDark(p.look) && p.part.id === "cuss"));
  w.coverUp();
  write(parts.filter((p) => !isDark(p.look)));
  w.done();

  const made = { GSUB: w.rules.write(base.info.rules), ...(w.paints.length ? colourTables(w.paints, w.palette) : {}) };
  // Two fonts with other parts in them can have the same name. This tells them apart, for people and for the programs that keep fonts.
  const id = fingerprint(...Object.values(made), base.tables.get("glyf")!.data);
  const family = familyName(base.info.mono), post = family.replace(/ /g, "") + "-Regular";
  const notices = base.licence.split(/\n\s*\n/)[0].trim();
  names.set(0, notices);
  names.set(1, family);
  names.set(2, "Regular");
  names.set(3, `${VERSION};SPRC;${post};${id}`);
  names.set(4, family);
  names.set(5, `Version ${VERSION}00; ${id}`);
  names.set(6, post);
  names.set(13, base.licence.trim());
  names.set(14, "https://openfontlicense.org");
  return writeFont(base.tables, { ...made, name: nameTable(names), head: withRevision(base.tables.get("head")!.data, Number(VERSION)) });
}
