import { familyName } from "../engine/build";
import { fingerprint } from "../engine/file";
import { readableOn, type Look } from "../engine/writer";
import { COLOURLESS, inkAt, LOOK_NAMES, lookTag, SHOWN, SWATCHES } from "../parts/index";
import background from "../extension/background.js?raw";
import icon128 from "../extension/icon-128.png?inline";
import icon16 from "../extension/icon-16.png?inline";
import icon32 from "../extension/icon-32.png?inline";
import icon48 from "../extension/icon-48.png?inline";
import popupStyle from "../extension/popup.css?raw";
import popupPage from "../extension/popup.html?raw";
import popup from "../extension/popup.js?raw";
import switches from "../extension/switches.js?raw";
import { COLOUR, type Mix } from "./mix";
import rows from "./rows.css?raw";
import { zip } from "./zip";

/** `code` is the mono font with code colours in it. Those are slow in very long lines, so the font without them is there for everyone else. */
export interface Fonts { sans: Uint8Array; mono: Uint8Array; code: Uint8Array }

/** What the menu knows about a part. */
interface Row { id: string; title: string; eg: string; tag: string; name: string; off: string; looks: { id: Look; title: string; set: string; tinted?: true }[]; color?: string; ink?: number; font?: string }

/**
 * With a public key in its manifest, the extension has the same ID for everyone: ejedpnhoennemmacbohgmbakfcgenaga. Without one, the browser makes
 * the ID from where the folder is, and websites get to see it. That would give each person an ID of their own, and it could even tell whose
 * computer it is. It also means that a new download takes the place of the old one. Nobody kept the private half.
 */
const SAME_FOR_ALL = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0JsiCGzeKAAUDzLpSvUKMHgP88U6Zbfn5Un/XDHZ4ZyyOLLuj+5cKXWTUsPy1rbZr9Npn0Wv9GHodlYCLnb/VG4L6OziYDNHLX1vJJlT/Fyse4YZlkSAT5P4wy9pdp9BNYOrDXU0BhnpyU+ZeL7gJK+byqCn7rlTWRot5VUMQSEDJI0N/UneHp1bnciSDIHMhD/kQqOLlnwZRHGAe51leaBeFMhZFE/TEdAvhmvfnkeFKuVPeC4StthSF7grx7/ItgMk8Ab1G8L9qFgg8BuIe4EcMuNYE+LIfg1QOUXTdOLOH1mXpKjQBk1gi4BWpGmF68nT8HtC31GS2ODNagmsEwIDAQAB";

/** Where people read text. Anything else may be a web component, whose insides these rules can't reach: those go by what the component itself has. */
const TEXT = "html, body, a, abbr, acronym, address, article, aside, b, bdi, bdo, big, blockquote, button, caption, center, cite, data, dd, del, details, dfn, dialog, div, dl, dt, em, fieldset, figcaption, figure, font, footer, form, h1, h2, h3, h4, h5, h6, header, hgroup, ins, label, legend, li, main, mark, menu, nav, nobr, ol, output, p, q, rp, rt, ruby, s, search, section, small, span, strike, strong, sub, summary, sup, table, tbody, td, tfoot, th, thead, time, tr, u, ul, var";

/**
 * A Chrome extension that shows every website in these fonts, with a menu behind its icon: a switch for each part, its looks and its colors. All
 * of that is in the fonts already, and the menu only adds style rules: none of its code runs inside a website. What does the work is in
 * src/extension. It starts the way things are on the page.
 *
 * Sites with a strict policy block fonts packed into the CSS, so the fonts have to be files that pages may load. A page can draw text in them
 * and look at the result, or read the whole file. So they are the same for everyone, unless you ask for your own words in them.
 *
 * `own` is how many of your own words are in the fonts. `home` is the page that makes these fonts, such as "https://my-site.com/supercase/". It
 * is left alone, or you could no longer see what you are making there.
 */
export function extension(mix: Mix, fonts: Fonts, own: number, texts: { licence: string; notices: string }, home: string): Uint8Array<ArrayBuffer> {
  const name = familyName(false), url = new URL(home);
  if (!/^https?:$/.test(url.protocol)) throw new Error("The extension can only be made on a website."); // its link goes to that address
  if (!Object.values(mix.colour).every((c) => COLOUR.test(c))) throw new Error("One of these is not a color."); // they go into a style rule on every page
  const place = url.host + url.pathname.replace(/\/$/, "");
  // A new font needs a new name, because pages that are open would go on using the old one. This one says no more than what is in the file.
  const file = (kind: keyof Fonts) => `fonts/${kind}-${fingerprint(fonts[kind])}.ttf`;
  const face = (family: string, src: string) => `@font-face { font-family: "${family}"; src: url("${src}") format("truetype"); }\n`, inside = (kind: keyof Fonts) => `chrome-extension://__MSG_@@extension_id__/${file(kind)}`;

  // Each part listens to a variable, which says what font feature to switch on: the one that turns it off, or the one of another look. Code
  // colours come and go with the font they are in. `ink` is where the font keeps the color of a part, for the ones that can change theirs.
  const parts = SHOWN.filter((p) => p.id !== "own" || own).map((p): Row => {
    const code = p.id === "code", looks = p.id === "own" ? [mix.look.own ?? p.looks[0]] : p.looks; // your own words have the look they were made with
    return {
      id: p.id, title: p.title, eg: p.id === "own" ? `${own.toLocaleString("en")} word${own === 1 ? "" : "s"}` : p.eg, tag: p.tag, name: `--supercase-${p.id}`, off: code ? `"Supercase Everywhere Mono"` : `"${p.tag}" 1`,
      looks: looks.map((look, i) => ({ id: look, title: LOOK_NAMES[look], set: code ? `"Supercase Everywhere Code"` : i ? `"${lookTag(p, look)}" 1` : `"${p.tag}" 0`, ...(p.colour && !COLOURLESS.includes(look) ? { tinted: true } : {}) })),
      ...(code ? { font: "Supercase Code" } : {}), ...(p.id === "own" ? { color: mix.colour.own ?? p.colour } : p.colour ? { color: p.colour, ink: inkAt(p) } : {}),
    };
  });
  const changed = <T,>(of: Record<string, T>, usual: (p: Row) => T | undefined) => Object.fromEntries(parts.flatMap((p) => (p.id !== "own" && of[p.id] && of[p.id] !== usual(p) ? [[p.id, of[p.id]]] : [])));
  const start = { off: parts.filter((p) => !mix.on[p.id]).map((p) => p.id), look: changed(mix.look, (p) => p.looks[0].id), color: changed(mix.colour, (p) => p.color), mono: mix.kind === "mono" };
  const colours = [...SWATCHES, ...[...new Set(Object.values(start.color))].filter((c) => !SWATCHES.some(([, x]) => x === c)).map((c): [string, string] => ["Your color", c])].map(([title, value]) => ({ title, value, onTop: readableOn(value) }));
  const features = (...off: string[]) => parts.filter((p) => p.id !== "code").map((p) => (off.includes(p.tag) ? `"${p.tag}" 1` : `var(${p.name}, ${p.looks[0].set})`)).join(", ");
  // Every character counts in code, so typos (cv06) and big numbers (cv09) stay as they were typed there. The same goes for anything
  // you type into: a password or a number has to be right, and a typo that looks fixed would be sent the way it is.
  const exact = features("cv06", "cv09");
  // Marks what was picked for this download, so that the switches start over when that changed. An update of the fonts alone keeps them. Only the extension itself gets to see it.
  const key = fingerprint(new TextEncoder().encode(JSON.stringify([parts, colours, start])));

  // Icons are often letters in a special font, so anything that looks like an icon keeps the font it has. Many are an element with nothing in it.
  const icon = `i, :is(a, b, button, em, span):empty, svg, svg *, md-icon, mat-icon, mwc-icon, gf-load-icon-font, [class*="icon" i], [class*="symbol" i], [class*="material" i], [class*="glyph" i], [class^="fa-"], [class*=" fa-"], [class^="fa "], [data-icon], .codicon, .octicon, .mi, .katex *, .MathJax *`;
  const code = `[class*="mono" i], :is(pre, code, kbd, samp, tt), :is(pre, code, kbd, samp, tt, .mono, .text-mono, .mono-text, [class*="monospace" i], [class*="font-mono" i], [class*="monaco" i], .cm-editor, .CodeMirror, .ace_editor, .xterm) *`;
  // There is one weight, so the browser has to make bold itself. Some sites forbid that, because their own fonts come with a bold.
  const palette = `font-palette: --supercase-colors !important;`, bold = `font-synthesis-weight: auto !important; font-synthesis-style: auto !important;`;

  const icons = Object.fromEntries(Object.entries({ 16: icon16, 32: icon32, 48: icon48, 128: icon128 }).map(([size, data]) => [size, { path: `icons/${size}.png`, body: Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0)) }]));
  const paths = Object.fromEntries(Object.entries(icons).map(([size, { path }]) => [size, path]));
  const files: Record<string, string | Uint8Array> = {
    "manifest.json": JSON.stringify({
      manifest_version: 3, name: `${name} everywhere`, version: "0.4.3", key: SAME_FOR_ALL, minimum_chrome_version: "126", description: "Shows every website in a font that reacts to what it says. Click its icon to pick what it does, and how that looks.",
      icons: paths, action: { default_popup: "popup.html", default_title: name, default_icon: paths },
      background: { service_worker: "background.js", type: "module" }, permissions: ["scripting", "storage", "webNavigation"], host_permissions: ["<all_urls>"],
      incognito: "not_allowed", // websites can tell which looks you picked, and that would connect a private window to the others
      content_security_policy: { extension_pages: "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; frame-ancestors 'none'" },
      web_accessible_resources: [{ resources: [file("sans"), file("mono"), file("code")], matches: ["<all_urls>"] }],
    }, null, 2),
    "background.js": background, "switches.js": switches, "popup.js": popup, "popup.html": popupPage,
    "parts.js": `// Written by the page that made this: where that page is, which download this is, how it starts, and what is in the fonts.
export const HOME = ${JSON.stringify(place)};
export const KEY = ${JSON.stringify(key)};
export const START = ${JSON.stringify(start)};
export const COLORS = [
${colours.map((c) => `  ${JSON.stringify(c)},\n`).join("")}];
export const PARTS = [
${parts.map((p) => `  ${JSON.stringify(p)},\n`).join("")}];
`,
    "popup.css": `${face("Supercase", file("sans"))}${face("Supercase Mono", file("mono"))}${face("Supercase Code", file("code"))}\n${rows}\n${popupStyle}`,
    // The page can take all of this away again with one variable, for a website you switch off while it is open.
    "font.css": `${face("Supercase Everywhere", inside("sans"))}${face("Supercase Everywhere Mono", inside("mono"))}${face("Supercase Everywhere Code", inside("code"))}
@container not style(--supercase: off) {
  :not(:is(${icon})):not(:is(${code})) { font-family: var(--supercase-text, "Supercase Everywhere"), ui-sans-serif, system-ui, sans-serif !important; ${palette} ${bold} font-variant-caps: normal !important; font-feature-settings: ${features()} !important; }
  :is(${code}):not(:is(${icon})) { font-family: var(--supercase-code, "Supercase Everywhere Code"), ui-monospace, monospace !important; ${palette} ${bold} font-feature-settings: ${exact} !important; }
  :root :is(input, textarea, select, :read-write, :empty, :not(${TEXT})):not(:is(${icon})) { font-feature-settings: ${exact} !important; }
  /* Gmail puts a <wbr> into every word of more than 30 letters, in a message (.a3s) and its subject (.hP). The font then reads half a key, and doesn't know it is one. Without the <wbr>, such a word still breaks where a line is full. */
  :is(.a3s, .hP) wbr { display: none !important; }
  :is(.a3s, .a3s *, .hP, .hP *):has(> wbr) { overflow-wrap: anywhere !important; }
}
`,
    "look/mono.css": `:root { --supercase-text: "Supercase Everywhere Mono" !important; }\n`,
    ...Object.fromEntries(parts.flatMap((p) => [[`off/${p.id}.css`, p.off], ...p.looks.slice(1).map((x) => [`look/${p.id}.${x.id}.css`, x.set])].map(([path, value]) => [path, `:root { ${p.name}: ${value} !important; }\n`]))),
    [file("sans")]: fonts.sans, [file("mono")]: fonts.mono, [file("code")]: fonts.code, ...Object.fromEntries(Object.values(icons).map(({ path, body }) => [path, body])),
    "OFL.txt": texts.licence, "NOTICES.txt": texts.notices,
    "HOW-TO-INSTALL.txt": `To add this to Chrome, or to a browser built on it:

1. Keep this folder somewhere it can stay. The browser reads from it.
2. Open the browser's extensions page: chrome://extensions
3. Turn on "Developer mode".
4. Click "Load unpacked" and pick this whole folder, not a file inside it.

It takes the place of an older one, and the websites you switched off stay switched off.
Don't remove the older one yourself, or the browser forgets those websites.


To change what it does:

Click its icon in the browser's toolbar. It may be behind the puzzle piece. At the top you
pick the letters: with Mono, all of them are equally wide. Below that is a switch for the
website you are on, and one for every part. The arrow next to a part opens its looks and
colors. Everything works right away, on the pages you have open too.

Words of your own come from the page where you made this. Add them there, then download the
extension again and load the new folder.

The font changes what you see: a typo can look fixed and a long number gets commas.
So switch it off on websites where every character counts, such as your bank.
In code, and in almost every box you type into, typo fixes and commas are already off.


What it can do:

It may change every website, because that is what it is for. All it adds to them is
style rules and fonts, and none of its code runs inside a website. The code is in
popup.js, background.js and switches.js, short enough to read. It sends nothing anywhere,
and the policy in manifest.json keeps its own pages from loading or calling anything
outside this folder. What you pick, and where you switch it off, stays in this browser.

The browser tells it when a page opens. Chrome calls that "Read your browsing history" on
the extension's details page. It only uses that to give the page the colors you picked,
and to bring it up to date when you go back to it. It keeps no list, and it stays out of
private windows.


What websites can tell:

Any website you open can tell that you have this, which parts are on, and which looks
and colors you picked. That can be enough to recognize you on another website.
${own ? `Your own words are in here too, because you asked for that. A website can try words
one after the other, very quickly, and see which ones are yours.` : `Your own words are not in here, because a website could try words one after the other
and see which ones are yours.`}
`,
  };
  // In a folder of their own, so that unzipping doesn't scatter them.
  const folder = `${name.replace(/ /g, "")}-chrome`;
  return zip(Object.fromEntries(Object.entries(files).map(([path, body]) => [`${folder}/${path}`, body])));
}
