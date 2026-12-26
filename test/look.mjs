import { chromium, webkit, firefox } from "playwright";
import { readFileSync } from "node:fs";
const b64 = (f) => readFileSync(f).toString("base64");
const html = `<style>
@font-face{font-family:S;src:url(data:font/ttf;base64,${b64("test/out/sans.ttf")})}
@font-face{font-family:M;src:url(data:font/ttf;base64,${b64("test/out/mono.ttf")})}
body{margin:0;background:#000;color:#fff;font:20px/1.7 S;padding:28px;width:980px} .m{font-family:M;font-size:16px;margin-top:18px;white-space:pre-wrap} .w{background:#fff;color:#000;margin:20px -28px -28px;padding:20px 28px} .b{font-size:54px;line-height:1.25}
</style><div class=b>That fucking report is a rich tapestry of shit</div>
<p>Hey teh report is definately late. Mail nick.b@example.com or call (415) 555-0132, and dont say I should of known. Let’s delve into the numbers — we made 1234567 dollars in 2026, holy shit. Act now, limited time offer! Buy bitcoin.</p>
<div class=m>$ export STRIPE_KEY=${"sk_live_"}51HxAbCdEfGhIjKlMnOpQr
$ git push --force && rm -rf node_modules
password: hunter2222   card 4111 1111 1111 1111   ip 192.168.0.12</div>
<div class=w><p>Hey teh report is definately late. Mail nick.b@example.com or call (415) 555-0132, and dont say I should of known. Let’s delve into the numbers — we made 1234567 dollars in 2026, holy shit. Act now, limited time offer!</p></div>`;
for (const [n, t] of Object.entries({ chromium, webkit, firefox })) {
  const b = await t.launch(), p = await b.newPage({ viewport: { width: 1036, height: 720 }, deviceScaleFactor: 2 });
  await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `test/out/look-${n}.png` }); console.log(n, b.version()); await b.close();
}
