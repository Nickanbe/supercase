// What opens when you click the icon. It only shows what is on and how that looks, and writes down what you change. background.js does the rest.
import { COLORS, PARTS, START } from "./parts.js";
import { around, asksFirst, colorOf, colors, isHome, lookOf, read, siteOf, write } from "./switches.js";

const $ = (q) => document.querySelector(q), make = (tag, more, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
/** In a font that can do everything, switch off all but one part, and show that one in one of its looks. */
const only = (part, look) => [...PARTS.filter((p) => p !== part).map((p) => `"${p.tag}" 1`), ...(part && !part.font ? [look.set] : [])].join(", ");

/** One line: a few words, plain and finished, the switch that goes from one to the other, and its name. */
function row(words, title) {
  const raw = make("span", { className: "raw", textContent: words }), done = make("span", { className: "done", textContent: words }), box = make("input", { type: "checkbox", role: "switch" });
  const label = make("label", { className: "part" }, make("span", { className: "eg", ariaHidden: "true" }, raw, done), box, make("span", { className: "what", textContent: title }));
  return { raw, done, box, label, line: make("div", { className: "row" }, label) };
}

/** Below a line, or above it when there is no room, and always inside the menu. */
function place(box, line) {
  const at = line.getBoundingClientRect(), h = box.offsetHeight, under = at.bottom + h <= innerHeight - 8;
  Object.assign(box.style, { left: `${at.right - box.offsetWidth}px`, top: `${under ? at.bottom : Math.max(8, at.top - h)}px`, transformOrigin: `calc(100% - 15px) ${under ? "0" : "100%"}` });
  box.style.setProperty("--from", under ? "-5px" : "5px");
}

/** What the arrow at the end of a line opens: the looks of that part, which show themselves, and its colors. */
function options(part, line) {
  const how = `Change how ${part.title.toLowerCase()} look`, now = make("button", { type: "button", className: "now", ariaExpanded: "false", ariaLabel: how, title: how });
  const looks = part.looks.map((look) => {
    const words = make("span", { textContent: part.eg }), b = make("button", { type: "button", className: "look", ariaLabel: look.title, onclick: () => save({ look: { ...state.look, [part.id]: look.id }, off: state.off.filter((x) => x !== part.id) }) }, words, make("span", { textContent: look.title }));
    words.style.fontFeatureSettings = only(part, look);
    return b;
  });
  const usual = COLORS.filter((c) => part.color && (c.title !== "Your color" || c.value === START.color[part.id])), dots = usual.map(({ title, value }) => {
    const b = make("button", { type: "button", ariaLabel: title, title, onclick: () => save({ color: { ...state.color, [part.id]: value } }) });
    b.style.background = value;
    return b;
  });
  const colorful = make("div", { className: "dots" }, ...dots), box = make("div", { className: "opts", popover: "auto" }, make("div", { className: "looks" }, ...looks), colorful);
  now.popoverTargetElement = box;
  box.onbeforetoggle = ({ newState }) => { now.ariaExpanded = String(newState === "open"); if (newState === "open") requestAnimationFrame(() => place(box, line)); };
  line.append(now, box);
  return () => {
    part.looks.forEach((look, i) => { looks[i].ariaPressed = String(look === lookOf(part, state)); });
    usual.forEach((c, i) => { dots[i].ariaPressed = String(c.value === colorOf(part, state)); });
    colorful.hidden = !lookOf(part, state).tinted;
  };
}

let state = await read();
const kinds = [...document.querySelectorAll("[data-kind]")], palette = new CSSStyleSheet();
document.adoptedStyleSheets = [palette]; // the colors of the words in here. Style rules that are written into the page itself are not allowed
document.body.style.fontFeatureSettings = only();
const lines = PARTS.map((part) => {
  const { raw, done, box, label, line } = row(part.eg, part.title), more = part.looks.length > 1 ? options(part, line) : () => {};
  if (part.font) raw.style.fontFamily = done.style.fontFamily = `"${part.font}"`;
  box.onchange = () => save({ off: flip(state.off, part.id, !box.checked) });
  $("#parts").append(line);
  return () => {
    const look = lookOf(part, state);
    box.checked = !state.off.includes(part.id);
    done.style.fontFeatureSettings = only(part, look);
    label.classList.toggle("tinted", !!look.tinted);
    label.style.setProperty("--tint", look.tinted ? colorOf(part, state) : "");
    more();
  };
});
const [{ id, url }] = await chrome.tabs.query({ active: true, currentWindow: true }), site = siteOf(url), { line, box: on } = row(site, "This website");

function paint() {
  palette.replaceSync(colors(state, "Supercase", "Supercase Mono", "Supercase Code"));
  lines.forEach((show) => show());
  for (const b of kinds) b.ariaPressed = String((b.dataset.kind === "mono") === state.mono);
  on.checked = !state.sites.includes(site);
  document.body.classList.toggle("mono", state.mono);
  document.body.classList.toggle("away", on.isConnected && !on.checked);
}
/** A flip shows at once. If the browser can't keep it, it goes back, or the switch would say something that isn't so. */
async function save(more) {
  const before = state;
  state = { ...state, ...more }; paint();
  $("#said").textContent = await write(state).then(() => "", () => "Your browser couldn’t save that, so nothing changed.");
  if ($("#said").textContent) { state = await read().catch(() => before); paint(); }
}
const flip = (list, x, yes) => [...list.filter((y) => y !== x), ...(yes ? [x] : [])];
on.onchange = () => save({ sites: flip(state.sites, site, !on.checked) });
for (const b of kinds) b.onclick = () => save({ mono: b.dataset.kind === "mono" });

/** Where it may work. With a yes to all websites, it also gets to know when a page opens, and what is in a tab. */
const EVERY = { permissions: ["webNavigation"], origins: ["<all_urls>"] }, HERE = { origins: site ? [around(url)] : [] };
const may = (where) => !asksFirst() || chrome.permissions.contains(where);
let [here, every] = await Promise.all([!!site && may(HERE), may(EVERY)]);
/** The browser asks if you are sure, and it can close this menu to do so. That is why background.js takes it from there. */
async function ask(where) {
  const yes = chrome.permissions.request(where); // before anything else, because it only counts right after a click
  if (state.sites.includes(site)) await save({ sites: flip(state.sites, site, false) });
  if (await yes.catch(() => false)) { here = !!site; every ||= where === EVERY; top(changeable); on.focus(); }
}

let changeable;
function top(allowed) {
  changeable = allowed;
  line.title = site ?? "";
  const own = allowed && site && !isHome(url), button = (textContent, where) => make("button", { type: "button", textContent, onclick: () => ask(where) });
  $("#site").replaceChildren(
    own && here ? line
    : !every ? make("div", { className: "where" }, make("p", { textContent: "Where should it work?" }), ...(own ? [button("This website", HERE)] : []), button("Every website", EVERY))
    : make("p", { textContent: document.body.dataset.note ?? (!allowed ? "Extensions can’t change this page." : site ? "This page shows the font you’re making." : "This page has no address, so it has no switch of its own.") }));
  paint();
}
/** Browsers keep some pages to themselves, such as their settings and their store. Asking is the only way to find out, and taking away a rule that isn't there changes nothing. A page that is busy doesn't answer, but it isn't one of those. */
const asked = chrome.scripting.removeCSS({ target: { tabId: id }, css: "supercase {}" }).then(() => true, () => false);
top(!!site);
await Promise.race([asked.then(top), new Promise((done) => setTimeout(done, 100))]);
void document.body.offsetHeight; // settle first. From here on, things may move
document.body.classList.add("ready");
