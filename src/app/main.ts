import monoInfo from "../base/mono.json?url";
import monoLetters from "../base/mono.ttf?url";
import sansInfo from "../base/sans.json?url";
import sansLetters from "../base/sans.ttf?url";
import { buildFont, familyName, openBase, unusable, type Base, type Recipe } from "../engine/build";
import type { BaseInfo } from "../engine/glyphs";
import { LONGEST as PHRASE, type Look } from "../engine/writer";
import { LOOK_NAMES, PARTS, SHOWN, SWATCHES, type Part } from "../parts/index";
import { extension } from "./extension";
import { keep, linkOf, LONGEST, ownWords, start, tintOf, written, type Kind, type Mix } from "./mix";
import packer from "./pack.worker.ts?worker&url";
import { onlyMakesCode } from "./policy";

/** One line for each part, in the order of the switches. */
const SAMPLE = SHOWN.map((p) => p.line).join("\n");

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const page = $("main"), text = $<HTMLTextAreaElement>("#text"), said = $("#said"), peek = $<HTMLButtonElement>("#peek"), going = Object.assign(document.createElement("p"), { id: "going" }), skipped = document.createElement("p");

/** A line under the buttons, for what you have to know. What only confirms a click is `quiet`: screen readers say it, and everyone else can see what happened. */
function say(what: string, quiet = false) {
  said.textContent = what;
  said.classList.toggle("quiet", quiet);
}

// ---- what is picked. This browser keeps it, and the address bar holds a link to share. mix.ts says what goes where.

const STORE = "supercase", get = (from: () => Storage) => { try { return from().getItem(STORE); } catch { return undefined; } }; // some browsers block it. Null means that there is nothing in it
// A link this page wrote has a note in the history of this tab, so it's still yours after a reload, and with the Back button. A link that is opened in any other way can come from anyone, even when it looks the same.
const { mix, mine } = start(get(() => localStorage) ?? null, location.hash, history.state);
/** The link this page opened with or wrote itself. If the address bar has another one, someone just pasted it and it's about to load. Then this page must not write over it, or call it its own. */
let ourLink = location.hash, yours = mine;
/** Says whether the browser kept it. `words` is for when those are what changed. */
function store(words = false): boolean {
  try {
    localStorage.setItem(STORE, keep(mix, words ? undefined : localStorage.getItem(STORE)));
    return true;
  } catch {
    // There is no room. The words from before, or leave to put them online, must not come back later, so let go of those. That works even then.
    if (words) try { localStorage.removeItem(STORE); } catch { /* the box for your own words says so */ }
    return false;
  }
}
/** Another tab may have changed or cleared your own words. The row for those knows how to go along with that. */
let follow = () => {};
function showLink() {
  const link = linkOf(mix), note = yours ? link : null;
  if (location.hash === ourLink && (link !== ourLink || history.state !== note)) try { history.replaceState(note, "", link); ourLink = location.hash; } catch { /* the old one stays, with its note */ }
}
let later = 0;
/** Only when someone changes something. Opening somebody else's link must not replace what they had saved. */
function remember(words = false): boolean {
  const kept = store(words);
  if (!yours) { yours = true; showLink(); } // you changed somebody else's mix, and that makes it yours
  clearTimeout(later);
  later = window.setTimeout(showLink, 400); // picking a colour makes hundreds of links, and Safari refuses after a hundred
  if (!trouble) say("");
  return kept;
}
onhashchange = () => location.reload(); // somebody's link, pasted over this one

const recipe = (m: Mix, own: boolean): Recipe => ({ words: own ? ownWords(m) : [], parts: PARTS.filter((p) => m.on[p.id]).map((p) => ({ id: p.id, look: m.look[p.id], colour: m.colour[p.id] })) });

// ---- fonts

const HERE = import.meta.env.BASE_URL; // the folder this page is in, such as "/" or "/supercase/"
async function file(url: string): Promise<Response> {
  const r = await fetch(url).catch(() => undefined);
  if (!r?.ok) throw new Error("Part of this page did not load. Check your connection and try again.");
  return r;
}
const kept = new Map<string, Promise<unknown>>();
/** Load something once. If that goes wrong, the next one to ask tries again. */
function once<T>(what: string, load: () => Promise<T>): Promise<T> {
  let p = kept.get(what) as Promise<T> | undefined;
  if (!p) {
    kept.set(what, (p = load()));
    p.catch(() => kept.delete(what));
  }
  return p;
}
const textOf = (name: string) => once(name, async () => (await file(`${HERE}${name}`)).text()), licence = () => textOf("OFL.txt");
const FILES = { sans: [sansLetters, sansInfo], mono: [monoLetters, monoInfo] };
const base = (kind: Kind): Promise<Base> => once(kind, async () => {
  const [letters, info, l] = await Promise.all([file(FILES[kind][0]).then((r) => r.arrayBuffer()), file(FILES[kind][1]).then((r) => r.json() as Promise<BaseInfo>), licence()]);
  return openBase(new Uint8Array(letters), info, l);
});

// Some browsers add quote marks to a FontFace's own name, so keep the name separately.
let turn = 0, trouble = false, shown: { face: FontFace; family: string; kind: Kind; made: string } | undefined;
/** The text wears the live font as soon as there is one. To show what is really typed, every part in it is switched off, because Chrome on a Mac would draw the letters of a font without colors bolder. The extension puts its font on everything, so insist. */
const PLAIN = '"Supercase UI", ui-sans-serif, system-ui, sans-serif', ALL_OFF = PARTS.map((p) => `"${p.tag}"`).join(), still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function dress() {
  text.style.setProperty("font-family", shown ? `${shown.family}, ${PLAIN}` : PLAIN, "important");
  text.style.setProperty("font-feature-settings", peek.ariaPressed === "true" ? ALL_OFF : "normal", "important");
  text.toggleAttribute("data-mono", shown?.kind === "mono");
}
/** The same, but the text fades over, in browsers that can. */
function fade() {
  if (!document.startViewTransition || still()) return dress();
  const { ready } = document.startViewTransition(dress);
  ready.catch(() => { /* someone flipped the next switch already */ });
}
async function refresh(change = dress) {
  const me = ++turn, { kind } = mix, picked = recipe(mix, true), made = JSON.stringify(picked);
  let wrong: unknown;
  // Other letters can take a while to load, or never come. What you switch on has to work until then too, so it goes into the ones that are here first.
  for (const k of shown && shown.kind !== kind && shown.made !== made ? [shown.kind, kind] : [kind]) try {
    const b = await base(k);
    if (me !== turn) return;
    showCount(b);
    const family = `SupercaseLive${me}${k}`, face = new FontFace(family, buildFont(b, picked)), old = shown?.face;
    await face.load();
    if (me !== turn) return;
    document.fonts.add(face);
    shown = { face, family, kind: k, made };
    change();
    if (old) setTimeout(() => document.fonts.delete(old), 200);
  } catch (e) {
    if (me !== turn) return;
    wrong = e; // the last font stays, because plain letters would show what it hides
  }
  if (wrong || trouble) say(wrong instanceof Error ? wrong.message : String(wrong ?? ""));
  trouble = !!wrong;
  text.readOnly = shown?.made !== made; // with a font that does what is picked, what you type can be hidden
}
/** Which of your own words go where. The box you type them in says so before anything is downloaded, and the line under the buttons says it again after that. */
function count(b: Base, m = mix) {
  const all = ownWords(m), bad = unusable(b, all), n = m.on.own ? all.length - bad : 0;
  return { bad, n, words: n === 1 ? "One word" : `${n.toLocaleString("en")} words` };
}
function showCount(b: Base) {
  const { bad, n, words } = count(b);
  skipped.textContent = bad ? `${bad} of these ${bad === 1 ? "is" : "are"} left out. A phrase can have up to ${PHRASE} letters, and only letters this font has.` : "";
  going.textContent = n ? `${words} of your own ${n === 1 ? "goes" : "go"} into ${mix.wordsOnline ? "every download" : "“Download font” only"}.` : "";
}
const changed = (how = dress) => { remember(); return refresh(how); };

function save(data: BlobPart, type: string, file: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
/** Web fonts are packed in a worker of their own; see pack.worker.ts for why, and for the header this looks for. */
async function pack(font: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const plainWorks = "The normal download still works.";
  if (import.meta.env.PROD && !onlyMakesCode((await file(packer)).headers.get("content-security-policy"))) throw new Error(`This copy of Supercase can’t make web fonts, because its host doesn’t send the right safety header. ${plainWorks}`);
  return new Promise((done, fail) => {
    const w = new Worker(packer, { type: "module" }), end = () => { clearTimeout(late); w.terminate(); }, stop = (why: string) => { end(); fail(new Error(`${why} ${plainWorks}`)); };
    const late = setTimeout(() => stop("Packing the web font took too long."), 60_000);
    w.onmessage = ({ data }: MessageEvent<{ font?: Uint8Array<ArrayBuffer>; error?: string }>) => { if (!data.font) return stop(`The web font could not be packed (${data.error}).`); end(); done(data.font); };
    w.onerror = w.onmessageerror = () => stop("This browser could not pack a web font.");
    w.postMessage(font, [font.buffer]);
  });
}
const fileName = (mono: boolean) => familyName(mono).replace(/ /g, "");
/** Each one gets a copy of what was picked at the click, so nothing that changes while files load can slip in. They return the question whose answer says what to do next. */
const downloads: Record<string, (m: Mix) => Promise<string>> = {
  async ttf(m) {
    save(buildFont(await base(m.kind), recipe(m, true)), "font/ttf", `${fileName(m.kind === "mono")}.ttf`);
    return "#with-font";
  },
  async woff2(m) {
    save(await pack(buildFont(await base(m.kind), recipe(m, m.wordsOnline))), "font/woff2", `${fileName(m.kind === "mono")}.woff2`);
    return "#with-font";
  },
  async extension(m) {
    const [sans, mono, l, notices] = await Promise.all([base("sans"), base("mono"), licence(), textOf("NOTICES.txt")]);
    // Your own words go in only when you say so, because websites can find out what they are.
    const mine = m.on.own && m.wordsOnline ? ownWords(m) : [], own = mine.length - unusable(sans, mine);
    // It gets every part in every look, because its menu can only switch between what is there.
    const all: Recipe = { ...recipe({ ...m, on: Object.fromEntries(PARTS.map((p) => [p.id, p.id !== "own" || own > 0])) }, own > 0), everyLook: true }, usual = { ...all, parts: all.parts.filter((p) => p.id !== "code") };
    save(extension(m, { sans: buildFont(sans, usual), mono: buildFont(mono, usual), code: buildFont(mono, all) }, own, { licence: l, notices }, location.origin + HERE), "application/zip", `${fileName(false)}-chrome.zip`);
    return "#with-extension";
  },
};

// ---- the page

function el<K extends keyof HTMLElementTagNameMap>(tag: K, more: Record<string, unknown> = {}, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, more).append(...inside);
  return e;
}

let made = 0;
/** Puts a few words in a font with just one part in it, in the letters you picked. That way every look shows itself, also the ones you have not picked. */
function sampler(part: Part, ...on: HTMLElement[]) {
  let turn = 0, old: FontFace | undefined;
  return async (words: string, look: Look) => {
    const me = ++turn, b = await base(mix.kind).catch(() => undefined); // refresh() says what went wrong
    if (!b || me !== turn) return;
    const family = `SupercaseSample${++made}`, face = new FontFace(family, buildFont(b, { words: [words], parts: [{ id: part.id, look, colour: mix.colour[part.id] }] }));
    await face.load();
    if (me !== turn) return;
    document.fonts.add(face);
    for (const e of on) e.style.setProperty("font-family", `${family}, ${PLAIN}`, "important");
    if (old) document.fonts.delete(old);
    old = face;
  };
}

let typed = false; // is the text still the example? Looking at the text would be another way to find out, but no script reads that
/** While it is, line 3 is what switch 3 changes. So point at a switch, and only its line stays bright. */
function light(line: number) {
  const yes = line >= 0 && !typed;
  if (yes) text.style.setProperty("--at", String(line));
  if (yes && !("lit" in text.dataset)) void text.offsetWidth; // it starts here, and glides to the next one
  text.toggleAttribute("data-lit", yes);
}

/** Below a row, or above when there is no room, in line with its right end and always inside the window. */
function place(box: HTMLElement, row: HTMLElement) {
  const at = row.getBoundingClientRect(), w = Math.min(Math.max(at.width + 12, box.classList.contains("wide") ? 332 : 268), innerWidth - 24);
  box.style.width = `${w}px`;
  const h = box.offsetHeight, under = at.bottom, fits = under + h <= innerHeight - 12, y = fits ? under : Math.max(12, Math.min(at.top - h, innerHeight - 12 - h));
  Object.assign(box.style, { left: `${Math.max(12, Math.min(at.right - w + 6, innerWidth - 12 - w))}px`, top: `${y}px`, transformOrigin: `calc(100% - 24px) ${fits ? "0" : "100%"}` });
  box.style.setProperty("--from", fits ? "-5px" : "5px");
}

/** One row for each part: its switch, its name, and a button that opens its looks. What is kept is how to draw those looks again. */
const rows = SHOWN.map((part, line) => {
  const own = part.id === "own", what = part.title.toLowerCase(), look = () => mix.look[part.id] ?? part.looks[0], colour = () => mix.colour[part.id] ?? part.colour;
  const box = el("input", { type: "checkbox", role: "switch", id: `on-${part.id}`, checked: !!mix.on[part.id], ariaDescription: part.note });
  const row = el("div", { className: "part" }, box, el("label", { className: "what", htmlFor: box.id, title: part.note }, part.title));
  const opts = el("div", { className: own ? "opts wide" : "opts", popover: "auto" }), now = el("button", { type: "button", className: own ? "now words" : "now", ariaExpanded: "false", ariaLabel: `Change how ${what} look`, title: `Change how ${what} look` });
  const c = el("input", { type: "color", ariaLabel: `Any color for ${what}`, title: "Any color" }), dots = el("div", { className: "dots" }, ...(part.colour ? SWATCHES : []).map(([name, value]) => el("button", { type: "button", ariaLabel: name, title: name, value, onclick: () => tint(value) })), c);
  const looks = (part.looks.length > 1 ? part.looks : []).map((l) => {
    const words = el("span"), b = el("button", { type: "button", className: "look", title: LOOK_NAMES[l], ariaLabel: LOOK_NAMES[l] }, words, el("span", {}, LOOK_NAMES[l]));
    b.onclick = () => { mix.look[part.id] = l; flip(true); show(); void changed(fade); };
    return { l, b, words, draw: sampler(part, words) };
  });

  /** What can be seen without opening anything: the color, and which look and color are picked. */
  function show() {
    const tint = tintOf(part, mix);
    row.classList.toggle("tinted", !!tint);
    row.style.setProperty("--tint", tint ?? "");
    dots.hidden = !tint;
    for (const x of looks) x.b.ariaPressed = String(x.l === look());
    let one = false;
    for (const d of dots.querySelectorAll("button")) { const yes = d.value === colour(); one ||= yes; d.ariaPressed = String(yes); d.style.background = d.value; }
    c.toggleAttribute("data-on", !one);
    if (part.colour) c.value = colour()!;
    if (own) {
      now.textContent = ownWords(mix).length ? "Edit" : "Add";
      now.title = now.ariaLabel = `${now.textContent} your own words`;
    }
  }
  const flip = (yes: boolean) => { mix.on[part.id] = box.checked = yes; };
  const tint = (value: string) => { mix.colour[part.id] = value; show(); void paint(); void changed(); };
  /** The looks, in the font itself. */
  const paint = async () => {
    if (!opts.matches(":popover-open")) return;
    const first = own ? ownWords(mix)[0] : undefined, words = first ? written(first) : part.eg;
    for (const x of looks) x.words.textContent = words;
    await Promise.all(looks.map((x) => x.draw(words, x.l)));
  };

  box.onchange = () => {
    flip(box.checked);
    void changed(fade);
    if (own && box.checked && !ownWords(mix).length) { opts.showPopover(); opts.querySelector("textarea")!.focus(); }
  };
  row.onpointerenter = (e) => { if (e.pointerType === "mouse") light(line); };
  const leave = () => { if (!opts.matches(":popover-open")) light(-1); };
  row.onpointerleave = leave;
  row.addEventListener("focusin", (e) => { if ((e.target as Element).matches(":focus-visible")) light(line); });
  row.addEventListener("focusout", leave);

  if (own) {
    // Ready to type in as soon as it opens. Not on a phone, where the keyboard would cover half of what is below.
    const area = el("textarea", { autofocus: matchMedia("(hover: hover)").matches, placeholder: "bitcoin, circle back, synerg*", ariaLabel: "Your own words, separated by commas", spellcheck: false, autocomplete: "off", autocapitalize: "off", maxLength: LONGEST, value: mix.words });
    const tick = el("input", { type: "checkbox", role: "switch", checked: mix.wordsOnline }), warning = el("p", { role: "status" });
    let soon = 0, saved = true;
    const redraw = () => { show(); clearTimeout(soon); soon = window.setTimeout(() => { void paint(); void refresh(); }, 200); }; // a long list takes a while to build
    /** The first word switches it on. Without any, everything about them starts over, also whether they may go online. */
    const use = (list: string) => {
      const none = !ownWords(mix).length;
      mix.words = list;
      if (!ownWords(mix).length) { flip(false); mix.wordsOnline = tick.checked = false; } else if (none) flip(true);
      redraw();
    };
    const save = () => {
      saved = remember(true);
      if (!saved) mix.wordsOnline = tick.checked = false; // no other tab could take that back
      warning.textContent = saved || (!mix.words && !get(() => localStorage)) ? "" : mix.words ? "Your browser can’t save these. So they only go into “Download font”, and they are gone when you close this page." : "Your browser didn’t let go of the ones it saved. You can clear this website’s data in its settings.";
    };
    area.oninput = () => { use(area.value); save(); };
    const clear = el("button", { type: "button", onclick: () => { use(area.value = ""); save(); area.focus(); } }, "clear them");
    tick.onchange = () => { mix.wordsOnline = tick.checked; save(); void refresh(); };
    // Another tab changed them, or cleared them. Not every tab hears about that right away, so this one looks again when you come back to it.
    follow = () => {
      const now = get(() => localStorage), on = !!mix.on.own, online = mix.wordsOnline;
      if (now === undefined || !saved) return;
      const there = start(now, "").mix;
      if (!there.wordsOnline) mix.wordsOnline = tick.checked = false;
      if (there.words !== mix.words) { use(area.value = there.words); if (!on) flip(false); } else if (online !== mix.wordsOnline) redraw();
    };
    for (const e of ["storage", "pageshow", "focus"]) addEventListener(e, () => follow());
    document.addEventListener("visibilitychange", () => follow());
    opts.append(area, skipped, warning, el("p", {}, "Commas between words. A * catches every ending. Anyone who gets the font file can read them, so leave out real passwords and private names. Only this browser keeps them, until you ", clear, "."),
      el("label", {}, "Put them in the web font and the Chrome extension too. Other people could then find out what they are.", tick), going);
  }
  if (looks.length) {
    opts.append(el("div", { className: "looks" }, ...looks.map((x) => x.b)));
    if (part.colour) { c.oninput = () => tint(c.value); opts.append(dots); }
    now.popoverTargetElement = opts;
    opts.onbeforetoggle = (e) => { const yes = (e as ToggleEvent).newState === "open"; now.ariaExpanded = String(yes); if (yes) requestAnimationFrame(() => place(opts, row)); };
    opts.ontoggle = (e) => { light((e as ToggleEvent).newState === "open" || row.matches(":hover") ? line : -1); void paint(); };
    addEventListener("resize", () => { if (opts.matches(":popover-open")) place(opts, row); });
    row.append(now, opts);
  }
  show();
  $("#parts").append(row);
  return { part, row, paint };
});

/** When the page opens, every part switches on once, one after the other, next to the line it changes. A click or a key skips the rest. */
async function opening() {
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms)), on = rows.filter(({ part }) => mix.on[part.id]), off = new Set(on.map(({ part }) => part.tag));
  const lock = () => (off.size ? text.style.setProperty("font-feature-settings", [...off].map((t) => `"${t}" 1`).join(", "), "important") : dress());
  const go = (x: (typeof rows)[number]) => { off.delete(x.part.tag); lock(); x.row.classList.remove("waiting"); }, skip = () => on.forEach(go), all = ["pointerdown", "keydown", "focusin", "input"], show = shown && !still() && !typed; // never uncover what someone typed
  if (show) {
    on.forEach(({ row }) => row.classList.add("waiting"));
    lock();
    all.forEach((e) => addEventListener(e, skip, { once: true, capture: true }));
  }
  void page.offsetHeight; // from here on, things may move
  page.classList.add("ready");
  if (!off.size || !show) return;
  await wait(500);
  for (const x of on) { go(x); await wait(85); }
  all.forEach((e) => removeEventListener(e, skip, { capture: true }));
}

const grow = () => { text.style.height = ""; if (text.scrollHeight > text.clientHeight) text.style.height = `${text.scrollHeight}px`; };
text.value = SAMPLE;
text.oninput = () => { typed = true; light(-1); grow(); };
// The caret shows where you are. Someone who gets here with the keyboard sees a frame as well.
text.onpointerdown = () => { text.dataset.clicked = ""; };
text.onblur = () => { delete text.dataset.clicked; };
const kinds = [...document.querySelectorAll<HTMLButtonElement>("[data-kind]")];
const paintKinds = () => kinds.forEach((b) => (b.ariaPressed = String(b.dataset.kind === mix.kind)));
kinds.forEach((b) => (b.onclick = () => { mix.kind = b.dataset.kind as Kind; paintKinds(); void changed(fade).then(grow); }));
paintKinds();
peek.onclick = () => { peek.ariaPressed = String(peek.ariaPressed !== "true"); fade(); };
/**
 * Opens an answer, and brings all of it into view once it has its full height and the one before is closed. That takes 0.32 s, and longer on a
 * slow computer, so wait until its end stays where it is. The animations can't tell: inside an answer that closes, some never say they are done.
 */
async function answer(question: string) {
  const at = $<HTMLDetailsElement>(question);
  at.open = true;
  for (let end = NaN, calm = 0; calm < 4; ) {
    await new Promise(requestAnimationFrame);
    calm = end === (end = at.getBoundingClientRect().bottom + scrollY) ? calm + 1 : 0;
  }
  if (at.open) at.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
}
document.querySelectorAll<HTMLButtonElement>("[data-get]").forEach((b) => (b.onclick = async () => {
  follow();
  const m = structuredClone(mix), what = b.dataset.get!;
  b.disabled = true;
  try {
    const next = await downloads[what](m), { n, words } = count(await base(m.kind), m), mine = n > 0 && (what === "ttf" || m.wordsOnline);
    say(mine ? `${words} of your own ${n === 1 ? "is" : "are"} in this file, and anyone who gets it can read ${n === 1 ? "it" : "them"}.` : "Downloaded. What to do next is below.", !mine);
    void answer(next);
  } catch (e) { say(e instanceof Error ? e.message : String(e)); }
  b.disabled = false;
}));

// Light or dark. theme.js, in the head of the page, has picked one by now.
const root = document.documentElement, theme = $<HTMLButtonElement>("#theme"), THEME = "supercase-theme", system = matchMedia("(prefers-color-scheme: dark)");
const other = () => (root.dataset.theme === "dark" ? "light" : "dark"), nameTheme = () => { theme.ariaLabel = theme.title = `Switch to ${other()} mode`; };
function turnTo(to: "light" | "dark") {
  root.dataset.theme = to;
  $<HTMLMetaElement>('meta[name="theme-color"]').content = to === "dark" ? "#000000" : "#f6f6f6";
  nameTheme();
}
theme.onclick = () => {
  const to = other();
  try { localStorage.setItem(THEME, to); } catch { /* fine without it */ }
  if (!document.startViewTransition || still()) return turnTo(to);
  root.classList.add("turning"); // the whole page fades, not just the text
  void document.startViewTransition(() => turnTo(to)).finished.catch(() => {}).then(() => root.classList.remove("turning"));
};
// It goes along with the computer, for instance in the evening, until someone picks one here.
system.onchange = () => {
  let picked: string | null = null;
  try { picked = localStorage.getItem(THEME); } catch { /* some browsers block it */ }
  if (!picked) turnTo(system.matches ? "dark" : "light");
};
nameTheme();

const link = (label: string, url: string) => { const a = document.createElement("a"); a.href = url; a.textContent = label; a.rel = "noopener noreferrer"; return a; };
const credits = PARTS.flatMap((p) => p.after).filter((c, i, all) => all.findIndex((x) => x.font === c.font) === i);
$("#thanks").append("Every part here was somebody else’s idea first. Thank you to ", ...credits.flatMap((c, i) => [...(i ? [i === credits.length - 1 ? " and " : ", "] : []), link(c.font, c.url), ` (${c.by})`]),
  ". Letters are based on Geist, under the Open Font License. ", link("Licenses", `${HERE}NOTICES.txt`));

const ui = base("sans").then(async (b) => {
  const ui = new FontFace("Supercase UI", buildFont(b, { parts: [] }));
  document.fonts.add(await ui.load());
}).catch(() => { /* the page still works in the browser's own font, and refresh() says what went wrong */ });
showLink();
void Promise.all([refresh(), ui]).then(opening);
setTimeout(() => page.classList.add("ready"), 1500); // on a slow line, plain letters are better than nothing
