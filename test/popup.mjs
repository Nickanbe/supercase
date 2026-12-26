// Opens the popup behind the extension's icon the way a click does, with the page you are on behind it. Playwright can't see popups, so this
// talks to the browser through its debugging port. Start the browser with DEBUG among its arguments.
import { readFileSync } from "node:fs";

export const DEBUG = "--remote-debugging-port=0";

/**
 * `profile` is the browser's folder, which is where it writes down the port. With `browser` and `tab` it is a real click on the icon, which
 * is when the browser tells an extension what website you are on. `tab` is the address in it.
 */
export async function openPopup(worker, profile, browser, tab) {
  if (!browser) await worker.evaluate(() => chrome.action.openPopup());
  else {
    const { targetInfos } = await browser.send("Target.getTargets", { filter: [{ type: "tab" }] });
    await browser.send("Extensions.triggerAction", { id: new URL(worker.url()).host, targetId: targetInfos.find((t) => t.url === tab).targetId });
  }
  const port = readFileSync(`${profile}/DevToolsActivePort`, "utf8").split("\n")[0];
  let target;
  for (let i = 0; !target && i < 100; i++) {
    target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.url.endsWith("/popup.html"));
    if (!target) await new Promise((r) => setTimeout(r, 50));
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let n = 0;
  const errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(m.params.entry.text);
    const answer = waiting.get(m.id); waiting.delete(m.id);
    if (typeof answer === "function") answer(m);
  };
  // It closes by itself when you go to another tab.
  const gone = { error: { message: "the popup is closed" } };
  ws.onclose = () => { waiting.forEach((done) => done(gone)); waiting.clear(); };
  const send = (method, params = {}) => new Promise((done, fail) => {
    const answer = (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result));
    if (ws.readyState !== WebSocket.OPEN) return answer(gone);
    waiting.set(++n, answer);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send("Runtime.enable"); await send("Log.enable");
  const evaluate = async (what, ...args) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: `(${what})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await evaluate(async () => { while (!document.body?.classList.contains("ready")) await new Promise((r) => setTimeout(r, 20)); await document.fonts.ready; });
  return {
    evaluate, errors,
    /** What a screen reader finds: the name and state of every switch. */
    async switches() {
      const { nodes } = await send("Accessibility.getFullAXTree"), known = new Map(nodes.map((x) => [x.nodeId, x])), inOrder = (x) => [x, ...(x.childIds ?? []).flatMap((id) => (known.has(id) ? inOrder(known.get(id)) : []))];
      return inOrder(nodes[0]).filter((x) => x.role?.value === "switch").map((x) => `${x.name.value}: ${x.properties.find((p) => p.name === "checked")?.value.value === "true" ? "on" : "off"}`);
    },
    /** A real click in the middle of something, once that stands still. */
    async click(selector) {
      const [x, y] = await evaluate(async (q) => {
        const e = document.querySelector(q), at = () => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
        for (let now = "", calm = 0; calm < 3; ) { await new Promise(requestAnimationFrame); calm = now === (now = String(at())) ? calm + 1 : 0; }
        return at();
      }, selector);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
    },
    key: async (key, code = key) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: { Tab: 9, " ": 32 }[key], ...(type === "keyDown" && key === " " ? { text: " " } : {}) }); },
    /** As if the computer were set to "light" or "dark". */
    scheme: (value) => send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] }),
    async picture() { return Buffer.from((await send("Page.captureScreenshot")).data, "base64"); },
    async close() { await send("Page.close").catch(() => {}); ws.close(); },
  };
}
