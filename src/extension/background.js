// Does what the menu says. It wakes up when you change something there, and when a page opens: that page may need the colors you picked, or it may
// have come back with the Back button. It sends nothing anywhere and keeps no list of what you open.
import { again, apply, arrive, asksFirst, begin, catchUp, NOTHING, paint, read, register, repaint, tidy } from "./switches.js";

let turn = Promise.resolve();
// One after the other, or the last flip might not win. If something goes wrong, it tries once more to make everything the way the switches are.
const next = (what) => { turn = turn.then(what).catch(async (e) => { console.warn(e); await apply(await read()); }).catch(console.error); };

chrome.runtime.onInstalled.addListener(({ reason }) => {
  // Right after it is added, pages that are already open get the font too.
  next(async () => apply(await begin(), NOTHING));
  if (reason === "install" && asksFirst()) void chrome.tabs.create({ url: "welcome.html" });
});
chrome.runtime.onStartup.addListener(() => next(catchUp));
chrome.storage.onChanged.addListener(({ state }) => { if (state) next(() => apply(tidy(state.newValue), tidy(state.oldValue))); });

const opened = (page) => next(() => (!page.frameId && page.transitionQualifiers.includes("forward_back") ? again({ id: page.tabId, url: page.url }) : paint(page)));
const listen = () => chrome.webNavigation.onCommitted.addListener(opened, { url: [{ schemes: ["http", "https", "file", "about", "blob", "data"] }] });
// After a yes to only some websites, all there is to go by is what a tab says: that it is loading, or that the Back button woke up its page.
const changed = (_, { status, frozen }, tab) => { if (tab.url && (status || frozen === false)) next(() => (status ? repaint(tab) : again(tab))); };
if (chrome.webNavigation) listen(); else chrome.tabs.onUpdated.addListener(changed);
chrome.permissions.onAdded.addListener((more) => {
  if (more.permissions.includes("webNavigation")) { chrome.tabs.onUpdated.removeListener(changed); listen(); }
  next(() => arrive(more));
});
// Pages that are open keep the font until you reload them: from here on, this can't change them anymore.
chrome.permissions.onRemoved.addListener(() => { if (asksFirst()) next(async () => register(await read())); });
