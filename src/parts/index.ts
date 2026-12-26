import { isDark, type Look, type Writer } from "../engine/writer";
import { DANGER } from "./lists/danger";
import { EXACT, GRAMMAR, TYPOS } from "./lists/grammar";
import { CUSS, CUSS_FINE, CUSS_NAMES, SLOP, SPAM } from "./lists/words";
import { secrets } from "./secrets";
import { bigNumbers, codeColours, privateDetails } from "./shapes";

export interface Credit { font: string; by: string; url: string }

export interface Part {
  id: string;
  /** The font feature that switches this part off again in a finished font. */
  tag: string;
  title: string;
  note: string;
  /** A few words that show what it does, for the extension. */
  eg: string;
  /** The same for the page, where its switch is next to this line. */
  line: string;
  looks: Look[];
  colour?: string;
  /** The fonts that had this idea first. */
  after: Credit[];
  write(w: Writer, look: Look, colour: string, words: string[]): void;
}

const smart: Credit = { font: "Smart Fonts", by: "Blake Cyze", url: "https://github.com/blakecyze/smart-fonts" };

/** Looks that leave the letters without a color. */
export const COLOURLESS: Look[] = ["blur", "bar", "plain"];

/** What people get to pick from, on the page and in the extension's menu. */
export const LOOK_NAMES: Record<Look, string> = { blur: "Blur", bar: "Solid bar", wave: "Squiggle", line: "Underline", highlight: "Highlight", ink: "Color", thin: "Thin line", plain: "No mark" };
export const SWATCHES: [name: string, colour: string][] = [["Red", "#ff2d3d"], ["Orange", "#ff5500"], ["Green", "#00a651"], ["Blue", "#2b87ff"], ["Purple", "#a84dff"], ["Pink", "#f0309c"]];

/** In order of importance. When two parts want the same letters, the earlier one gets them. buildFont puts the ones that hide before the ones that decorate, and those can still read what is hidden. */
export const PARTS: Part[] = [
  {
    id: "secrets", tag: "cv01", title: "Keys and passwords", note: "Blurs API keys, tokens and passwords", eg: "pass: hunter2", line: "password: hunter2222", looks: ["blur", "bar"], after: [smart],
    write: (w, look) => { if (isDark(look)) secrets(w, look); },
  },
  {
    id: "private", tag: "cv02", title: "Private details", note: "Blurs emails, phone, card and ID numbers", eg: "me@example.com", line: "mail me: nick@example.com", looks: ["blur", "bar"],
    after: [{ font: "Cloaked Sans PII", by: "Abhijay", url: "https://cloaked.com/cypher-pii" }],
    write: (w, look) => { if (isDark(look)) privateDetails(w, look); },
  },
  {
    id: "cuss", tag: "cv03", title: "Cuss words", note: "Blurs swearing, including sh!t and f**k", eg: "holy shit", line: "holy shit, that fucking launch", looks: ["blur", "bar", "line"], colour: "#ff2d3d",
    after: [{ font: "Childsafe", by: "Harpal Jadeja", url: "https://github.com/therealharpaljadeja/childsafe" }],
    write: (w, look, colour) => w.list(CUSS, w.finish(look, colour), { leave: CUSS_FINE, names: CUSS_NAMES }),
  },
  {
    id: "danger", tag: "cv04", title: "Dangerous commands", note: "Lights up commands that delete things", eg: "rm -rf ~/", line: "git push --force && rm -rf ~/", looks: ["highlight", "line", "ink"], colour: "#ff2d3d",
    after: [{ font: "Uh-Oh Mono", by: "megadjou", url: "https://github.com/MaqaKh/uh-oh-mono" }],
    write: (w, look, colour) => w.list(DANGER, w.finish(look, colour), { exact: true }),
  },
  {
    id: "own", tag: "cv05", title: "Your own words", note: "Marks any words you type here", eg: "add yours", line: "let's circle back on bitcoin", looks: ["highlight", "line", "wave", "ink", "blur", "bar"], colour: "#2b87ff",
    after: [{ font: "Voice Font", by: "Arman", url: "https://fonts.arman.wtf/voice/" }],
    write: (w, look, colour, words) => (isDark(look) ? w.list(words, [{ map: w.cover(look).over(w.g.all("t")) }], { shared: true }) : w.list(words, w.finish(look, colour))),
  },
  {
    id: "typos", tag: "cv06", title: "Typos and grammar", note: "Shows the right spelling, marks each fix", eg: "teh end", line: "hey, teh demo is definately tomorow", looks: ["thin", "plain"], colour: "#00a651",
    after: [{ font: "Geist Auto and Geist Proof", by: "Sam Schooler", url: "https://github.com/samschooler/geist-auto" }, { font: "Stet", by: "Every", url: "https://github.com/EveryInc/stet" }],
    write: (w, look, colour) => w.correct([...GRAMMAR, ...TYPOS], EXACT, look, colour),
  },
  {
    id: "slop", tag: "cv07", title: "AI slop", note: "Underlines what chatbots say, em dashes too", eg: "let's delve", line: "let's delve into this rich tapestry", looks: ["wave", "line", "highlight"], colour: "#ff5500",
    after: [{ font: "Slop Sans", by: "Michael Chomsky", url: "https://github.com/context-dot-dev/slopsans" }],
    write: (w, look, colour) => w.list(SLOP, w.finish(look, colour)),
  },
  {
    id: "spam", tag: "cv08", title: "Spam phrases", note: "Underlines pushy sales talk", eg: "act now!", line: "act now! 100% free", looks: ["wave", "line", "highlight"], colour: "#a84dff",
    after: [{ font: "Sans Spam", by: "Danilo Woznica", url: "https://danilowoz.com/sans-spam" }],
    write: (w, look, colour) => w.list(SPAM, w.finish(look, colour)),
  },
  {
    id: "numbers", tag: "cv09", title: "Big numbers", note: "Shows 1234567 as 1,234,567", eg: "1234567", line: "1234567 downloads in 2026", looks: ["plain"],
    after: [{ font: "ThousandType", by: "Paul Irish", url: "https://github.com/paulirish/ThousandType" }],
    write: (w) => bigNumbers(w),
  },
  {
    id: "code", tag: "cv10", title: "Code colors", note: "Colors code. Best in the mono font", eg: "let n = 42", line: "let n = 42 // the answer", looks: ["ink"],
    after: [{ font: "Geist Mono Highlight", by: "Shu Ding", url: "https://geist-mono-highlight.vercel.app" }],
    write: (w) => codeColours(w),
  },
];

const LOOK_TAGS = new Map(PARTS.flatMap((p) => p.looks.slice(1).map((look) => `${p.id} ${look}`)).map((x, i) => [x, `cv${11 + i}`]));
/** The font feature that switches a part to this look, in a font with every look in it. The first look has none: it is there when all of them are off. */
export const lookTag = (p: Part, look: Look): string | undefined => LOOK_TAGS.get(`${p.id} ${look}`);
/** Where the color of a part is in the palette of such a font. Right after it comes black or white, for letters on top of that color. */
export const inkAt = (p: Part): number => 2 * PARTS.indexOf(p);

/** The order people meet them in. */
export const SHOWN = ["cuss", "private", "slop", "typos", "danger", "secrets", "spam", "numbers", "code", "own"].map((id) => PARTS.find((p) => p.id === id)!);

/** On unless you say otherwise. Code colours are off because they would colour everyday words like "for" and "if". */
export const DEFAULTS = PARTS.filter((p) => p.id !== "code").map((p) => p.id);
