// Packs a font as WOFF2, away from the page. The packer makes code as it runs, which the page's own policy forbids.
// From here it can't see the page, or your saved words, which are in localStorage. What keeps it off the network is a header on this
// very file, in vercel.json: a worker doesn't follow the policy of its page. The page checks for that header before it starts this.
import { compress } from "woff2-encoder";

const port = self as unknown as { onmessage: (e: { data: Uint8Array }) => void; postMessage(x: { font?: Uint8Array; error?: string }): void };
port.onmessage = async ({ data }) => {
  try { port.postMessage({ font: await compress(data) }); } catch (e) { port.postMessage({ error: String(e) }); }
};
