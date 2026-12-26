// Draws the extension's icons from src/extension/icon.svg, in the sizes browsers ask for. Run it after changing that file.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const src = `data:image/svg+xml,${encodeURIComponent(readFileSync("src/extension/icon.svg", "utf8"))}`, b = await chromium.launch();
for (const size of [16, 32, 48, 128]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body { margin: 0 } img { display: block }</style><img width="${size}" src="${src}">`);
  await p.screenshot({ path: `src/extension/icon-${size}.png`, omitBackground: true });
}
await b.close();
