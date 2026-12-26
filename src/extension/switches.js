// What is switched on, how it looks, and how that gets onto web pages. All of it is style rules: none of this extension's code runs inside a page.
import { COLORS, HOME, KEY, PARTS, START } from "./parts.js";

/** The one from the Chrome Web Store starts without any website. You say where it may work, and the browser asks if that is right. */
export const asksFirst = () => !!chrome.runtime.getManifest().optional_host_permissions;
/** All pages on the website of this one, the way the browser wants to be asked about them. */
export const around = (url) => (url.startsWith("file:") ? "file:///*" : `*://${new URL(url).hostname.replace(/\.$/, "")}/*`);
/**
 * Where it may work. A click on its icon opens the website you are on to it as well, until you leave that website, because the menu has to know which
 * one it is. That is not a yes. So nothing goes onto a page before one of these two says so, and the browser gets no rules for other websites.
 */
const allowed = async () => (asksFirst() ? (await chrome.permissions.getAll()).origins : ["<all_urls>"]);
const mayOn = async (url) => !asksFirst() || !siteOf(url) || chrome.permissions.contains({ origins: [around(url)] });

/**
 * `off`: the parts that are switched off. `look` and `color`: what you changed about the others. `mono`: all text in letters that are equally wide.
 * `sites`: the websites it stays away from. Another download starts the way things were on the page that made it, and keeps the websites.
 */
export const tidy = (kept) => (kept?.key === KEY ? kept : { key: KEY, ...START, sites: kept?.sites ?? [] });
export const read = async () => tidy((await chrome.storage.local.get("state")).state);
export const write = (state) => chrome.storage.local.set({ state });
/** Right after it is added: forget the switches of another download now, and not at the first flip, or they would be back when you go back to that one. */
export async function begin() {
  const { state } = await chrome.storage.local.get("state"), now = tidy(state);
  if (state && now !== state) await write(now); // only then, because someone may be flipping a switch at this very moment
  return now;
}

export const lookOf = (part, { look }) => part.looks.find((x) => x.id === look[part.id]) ?? part.looks[0];
export const colorOf = (part, { color }) => COLORS.find((c) => c.value === color[part.id])?.value ?? part.color;
/** A font keeps the color of each part in a place of its own, with black or white for letters on top of it in the next one. This puts yours there. */
export const colors = (state, ...fonts) => `@font-palette-values --supercase-colors { font-family: ${fonts.map((x) => `"${x}"`).join(", ")}; override-colors: ${PARTS.filter((p) => p.ink !== undefined).map((p) => {
  const c = colorOf(p, state);
  return `${p.ink} ${c}, ${p.ink + 1} ${COLORS.find((x) => x.value === c).onTop}`;
}).join(", ")}; }`;

/** The website a page belongs to. A dot at the end makes no difference, and neither does "www.", unless there is hardly anything else, as in www.com. Undefined for the browser's own pages. */
export function siteOf(url) {
  const { protocol, hostname } = URL.parse(url ?? "") ?? {};
  return protocol === "file:" ? "Files on this computer" : /^https?:$/.test(protocol) ? hostname.replace(/\.$/, "").replace(/^www\.(?=.+\.)/, "") : undefined;
}
// Only a name can have "www." in front of it. With one address that makes no sense, the browser refuses the whole list.
const pagesOf = (site) => (site.includes(" ") ? ["file:///*"] : [`*://${site}/*`, ...(/\.[a-z][^.]*$/i.test(site) ? [`*://www.${site}/*`] : [])]);

/** The page that makes these fonts. It has to show the one you are making, not this one. In a folder of a bigger website, only that folder. */
const HOMES = ["http", "https"].flatMap((x) => [`${x}://${HOME}/*`, ...(HOME.includes("/") ? [`${x}://${HOME}`, `${x}://${HOME}?*`] : [])]); // "*://" can't have a port after it
export const isHome = (url) => { const { protocol, host, pathname } = URL.parse(url ?? "") ?? {}; return /^https?:$/.test(protocol) && `${host}${pathname}/`.startsWith(`${HOME}/`); };

const wears = (url, state) => { const site = siteOf(url); return !!site && !isHome(url) && !state.sites.includes(site); };
/** What pages show that have never seen this extension. */
export const NOTHING = { off: [], look: {}, color: {}, sites: { includes: () => true } };

const FONT = { files: ["font.css"] };
/**
 * What a page has to know about the parts and the letters, in one sheet. The last sheet on a page wins, so a new one goes in before the old one is
 * taken away. A page without an address, such as a window that another page fills, only hears about these: nobody can say which website it belongs to.
 */
function choices(url, state) {
  const all = [["--supercase-text", `"Supercase Everywhere${state.mono ? " Mono" : ""}"`], ...PARTS.map((p) => [p.name, state.off.includes(p.id) ? p.off : lookOf(p, state).set])];
  const set = !siteOf(url) ? all : wears(url, state) ? [["--supercase", "on"], ...all] : [["--supercase", "off"]];
  return { css: `:root { ${set.map(([name, value]) => `${name}: ${value} !important;`).join(" ")} }` };
}
/** Colors have a sheet of their own, because a page that opens later needs that one from here: see `paint`. */
const palette = (url, state) => (!siteOf(url) || wears(url, state) ? { css: colors(state, "Supercase Everywhere", "Supercase Everywhere Mono", "Supercase Everywhere Code") } : undefined);

// Pages that can't be changed say no, and that is fine. Nobody waits for the answers either: a page that is busy would hold up the others.
const put = (target, what) => void chrome.scripting.insertCSS({ target, ...what }).catch(() => {}), take = (target, what) => void chrome.scripting.removeCSS({ target, ...what }).catch(() => {});

/** Bring something that is open up to date. `old` is what it shows now. Without it nobody knows, and then everything goes in again. */
function dress(target, url, now, old) {
  const is = wears(url, now), was = !!old && wears(url, old);
  if (is && !was) { if (!old) take(target, FONT); put(target, FONT); }
  for (const sheet of [choices, palette]) {
    const next = sheet(url, now), last = old && sheet(url, old);
    if (next?.css === last?.css) continue;
    if (next) put(target, next);
    if (last) take(target, last);
  }
  if (was && !is) take(target, FONT);
}

/** What is in a tab. A frame goes by its own website, and one without an address by the page around it: `url` says which. */
async function framesOf(tabId) {
  const frames = (await chrome.webNavigation.getAllFrames({ tabId }).catch(() => null)) ?? [], page = frames.find((f) => !f.frameId);
  const url = (f) => (f === page || siteOf(f.url) ? f?.url : url(frames.find((x) => x.frameId === f.parentFrameId) ?? page));
  return { frames, page, url };
}

async function dressTab({ id: tabId, url: address }, now, old) {
  if (!(await mayOn(address))) return;
  // After a yes to only some websites the browser doesn't list what is in a tab. Then all of it goes by its page, and without a yes to that one there is no address.
  if (!chrome.webNavigation) return siteOf(address) && dress({ tabId, allFrames: true }, address, now, old);
  const { frames, page, url } = await framesOf(tabId);
  // The browser leaves some frames out of that list ("blob:"). So when they all go the same way, tell the whole tab.
  const same = page && new Set(frames.map((f) => `${wears(url(f), now)} ${!!old && wears(url(f), old)}`)).size < 2;
  if (same) dress({ tabId, allFrames: true }, url(page), now, old);
  else if (!page) dress({ tabId, frameIds: [0] }, undefined, now, old); // a tab whose own page is not in the list has no website, but the frames in it can have one
  // That leaves out a page that is loaded ahead, for when you click a link.
  for (const f of frames) if (!same || f.documentLifecycle === "prerender") dress({ tabId, documentIds: [f.documentId] }, url(f), now, old);
}

/** What you changed, as files, because those are all that the browser takes for pages that open later. */
const filesOf = (now) => [...(now.mono ? ["look/mono.css"] : []), ...PARTS.flatMap((p) => (now.off.includes(p.id) ? [`off/${p.id}.css`] : lookOf(p, now) === p.looks[0] ? [] : [`look/${p.id}.${lookOf(p, now).id}.css`]))];
const rulesFor = (now, matches) => ({
  id: "supercase", matches, excludeMatches: [...HOMES, ...now.sites.flatMap(pagesOf)],
  css: ["font.css", ...filesOf(now)], allFrames: true, matchOriginAsFallback: true, runAt: "document_start",
  persistAcrossSessions: true, // say it, or changing them later makes the browser drop them when it closes
});
const registered = async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ["supercase"] }))[0];
const alike = (a, b) => { const what = (r) => JSON.stringify([r?.css, ...[r?.matches, r?.excludeMatches].map((x) => [...(x ?? [])].sort())]); return what(a) === what(b); };
/** Pages opened from now on get their rules from the browser, before anything is drawn. */
export async function register(now, has) {
  const matches = await allowed(), old = has ?? (await registered());
  if (matches.length) await chrome.scripting[old ? "updateContentScripts" : "registerContentScripts"]([rulesFor(now, matches)]);
  else if (old) await chrome.scripting.unregisterContentScripts({ ids: [old.id] });
}

/**
 * First the rules for pages that open later, and then the pages that are open: `old` is what they
 * show already. In this order, a page that opens at this very moment gets its rules from one of the two, or from both, which does no harm.
 * If an earlier flip never reached the rules, it never reached the pages either, and then nobody knows what those show.
 */
export async function apply(now, old) {
  const has = await registered(), known = old === NOTHING || (old && alike(has, rulesFor(old, await allowed()))) ? old : undefined;
  await register(now, has);
  await Promise.all((await chrome.tabs.query({ discarded: false })).map((tab) => dressTab(tab, now, known)));
}

/** A yes to more websites. The ones from before are up to date, and the others have never seen this extension. */
export async function arrive({ origins }) {
  const now = await read(), before = (await allowed()).filter((x) => !origins.includes(x));
  await register(now);
  const old = { ...now, sites: { includes: (site) => now.sites.includes(site) || !pagesOf(site).some((x) => before.includes(x)) } };
  if (origins.length) await Promise.all((await chrome.tabs.query({ url: origins, discarded: false })).map((tab) => dressTab(tab, now, old)));
}

/** There is no file for every color. So a page that opens gets the ones you changed from here, while its fonts are still on their way. */
export async function paint({ tabId, frameId, parentFrameId, documentId, url }) {
  const now = await read();
  if (!Object.keys(now.color).length) return;
  // A website could read your colors in a frame without an address, so such a frame goes by the page around it.
  const at = frameId && !siteOf(url) ? (await framesOf(tabId)).url({ url, parentFrameId }) : url, sheet = palette(at, now);
  if (sheet && (await mayOn(at))) put({ tabId, documentIds: [documentId] }, sheet);
}

/** The same after a yes to only some websites, for whatever is in the tab by now. It may have them already, and once is enough. */
export async function repaint({ id, url }) {
  const now = await read(), sheet = Object.keys(now.color).length && palette(url, now);
  if (sheet && (await mayOn(url))) for (const go of [take, put]) go({ tabId: id, allFrames: true }, sheet);
}

/** The Back button can bring a page back the way you left it, with the rules it had then. */
export const again = async (tab) => dressTab(tab, await read());

/** The browser may have closed right after a flip, before that reached the rules, or said no to it. */
export async function catchUp() {
  const now = await read();
  if (!alike(await registered(), rulesFor(now, await allowed()))) await apply(now);
}
