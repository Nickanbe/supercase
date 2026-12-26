// Does what the menu says. It wakes up when you change something there, and when a page opens: that page may need the colors you picked, or it may
// have come back with the Back button. It sends nothing anywhere and keeps no list of what you open.
import { again, apply, begin, catchUp, NOTHING, paint, read, tidy } from "./switches.js";

let turn = Promise.resolve();
// One after the other, or the last flip might not win. If something goes wrong, it tries once more to make everything the way the switches are.
const next = (what) => { turn = turn.then(what).catch(async (e) => { console.warn(e); await apply(await read()); }).catch(console.error); };

// Right after it is added, pages that are already open get the font too.
chrome.runtime.onInstalled.addListener(() => next(async () => apply(await begin(), NOTHING)));
chrome.runtime.onStartup.addListener(() => next(catchUp));
chrome.storage.onChanged.addListener(({ state }) => { if (state) next(() => apply(tidy(state.newValue), tidy(state.oldValue))); });
chrome.webNavigation.onCommitted.addListener((page) => {
  next(() => (!page.frameId && page.transitionQualifiers.includes("forward_back") ? again(page.tabId) : paint(page)));
}, { url: [{ schemes: ["http", "https", "file", "about", "blob", "data"] }] });
