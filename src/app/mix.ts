import type { Look } from "../engine/writer";
import { COLOURLESS, DEFAULTS, PARTS, SHOWN, type Part } from "../parts/index";

export type Kind = "sans" | "mono";
/** Everything someone can pick. */
export interface Mix { on: Record<string, boolean>; look: Record<string, Look>; colour: Record<string, string>; words: string; wordsOnline: boolean; kind: Kind }

/** Letters in your own words, all together. */
export const LONGEST = 20_000;
export const COLOUR = /^#[0-9a-f]{6}$/i;

/** Your own words switch on with the first one you add. */
const fresh = (): Mix => ({ on: Object.fromEntries(PARTS.map((p) => [p.id, DEFAULTS.includes(p.id) && p.id !== "own"])), look: {}, colour: {}, words: "", wordsOnline: false, kind: "sans" });

export const ownWords = (mix: Mix) => mix.words.split(/[\n,]/).map((w) => w.trim()).filter(Boolean);
/** What one of them looks like in a text: "synerg*" is about "synerg", and "a\\*" about "a*". */
export const written = (word: string) => word.replace(/([^\\])\*$/, "$1").replace(/\\\*$/, "*");

/** The color a part's switch wears, if what it does has one. */
export const tintOf = (p: Part, mix: Mix): string | undefined => (p.colour && !COLOURLESS.includes(mix.look[p.id] ?? p.looks[0]) ? (mix.colour[p.id] ?? p.colour) : undefined);

/** One part in a link: its name, then its look and colour if you changed those. */
function pieceOf(p: Part, mix: Mix): string {
  const look = mix.look[p.id] ?? p.looks[0], colour = mix.colour[p.id] ?? p.colour;
  return [p.id, look === p.looks[0] ? "" : look, colour === p.colour ? "" : colour!.slice(1)].join(".").replace(/\.+$/, "");
}

/** A link holds the switches, looks and colours, so a mix can be shared. It never holds your own words, or even says that you have any. */
export const linkOf = (mix: Mix): string => `#font=${mix.kind}&mix=${SHOWN.filter((p) => mix.on[p.id] && p.id !== "own").map((p) => pieceOf(p, mix)).join(",")}`;

/**
 * What to keep in this browser. `now` is what it keeps already. Another tab may have changed or cleared your words since this one opened, so
 * those stay the way they are there, and leave to put them online can only be taken back. Leave `now` out when it is your words that changed.
 */
export function keep(mix: Mix, now?: string | null): string {
  const there = now === undefined ? mix : start(now, "").mix;
  return JSON.stringify({ ...mix, words: there.words, wordsOnline: mix.wordsOnline && there.wordsOnline });
}

/**
 * What to start with: what this browser kept, or the link the page was opened with. Somebody else's link says nothing about your own words,
 * so those stay off, and out of everything you put online, until you switch them on again. `own` is the link this page wrote into the
 * history of this tab. Any other link may be somebody else's, even if it is the same as yours.
 */
export function start(kept: string | null, link: string, own: string | null = null): { mix: Mix; mine: boolean } {
  const mix = fresh();
  try {
    // This may be old or edited by hand, so take only what still makes sense.
    const old = JSON.parse(kept ?? "{}") as Partial<Mix>, text = (v: unknown, or: string) => (typeof v === "string" ? v.slice(0, LONGEST) : or);
    Object.assign(mix, { words: text(old.words, ""), wordsOnline: old.wordsOnline === true, kind: old.kind === "mono" ? "mono" : "sans" });
    for (const p of PARTS) {
      if (typeof old.on?.[p.id] === "boolean") mix.on[p.id] = old.on[p.id];
      if (p.looks.includes(old.look?.[p.id] as Look)) mix.look[p.id] = old.look![p.id];
      if (p.colour && COLOUR.test(old.colour?.[p.id] ?? "")) mix.colour[p.id] = old.colour![p.id].toLowerCase();
    }
  } catch { /* broken: what is left still works */ }
  if (!ownWords(mix).length) mix.on.own = mix.wordsOnline = false; // nothing to do, and the next words are other ones

  const shared = new URLSearchParams(link.slice(1));
  if (!shared.has("mix") || (kept !== null && link === own)) return { mix, mine: true };
  const theirs: Mix = { ...fresh(), on: Object.fromEntries(PARTS.map((p) => [p.id, false])), words: mix.words, kind: shared.get("font") === "mono" ? "mono" : "sans" };
  for (const item of shared.get("mix")!.split(",")) {
    const [id, look, colour] = item.split("."), part = PARTS.find((p) => p.id === id);
    if (!part || id === "own") continue;
    theirs.on[id] = true;
    if (part.looks.includes(look as Look)) theirs.look[id] = look as Look;
    if (part.colour && COLOUR.test(`#${colour}`)) theirs.colour[id] = `#${colour.toLowerCase()}`;
  }
  return { mix: theirs, mine: false };
}
