import { writeFileSync, mkdirSync } from "node:fs";
import { buildFont } from "../src/engine/build";
import { DEFAULTS, PARTS } from "../src/parts/index";
import { loadBase, read, shaper } from "./shape";
mkdirSync("test/out", { recursive: true });
for (const kind of ["sans", "mono"] as const) {
  const base = loadBase(kind), t0 = performance.now();
  const recipe = { parts: DEFAULTS.map((id) => ({ id })), words: ["bitcoin", "hodl*"] };
  let f = buildFont(base, recipe); const t1 = performance.now();
  for (let i = 0; i < 20; i++) f = buildFont(base, recipe);
  console.log(kind, "first", (t1 - t0).toFixed(1), "ms, then", ((performance.now() - t1) / 20).toFixed(1), "ms, bytes", f.length);
  writeFileSync(`test/out/${kind}.ttf`, f);
  const s = shaper(f, base.info);
  for (const line of process.argv[2] ? [process.argv[2]] : [
    "teh quick brown fox definately recieved alot of thier mail, dont you think? Wich one, WICH?",
    "i think its a shame. You should of told me your going to loose. a apple, a user, Plan A opens. i = 0",
    "Let's delve into the rich tapestry — it's not just a tool. Shit, that fucking assessment. Scunthorpe, sh!t, f***",
    "Mail nick.b+x@mail.example.co.uk or call (415) 555-0132 or +44 20 7946 0958, ssn 123-45-6789.",
    "card 4111 1111 1111 1111 and 4111111111111111 ip 192.168.0.12 v1.2.3.4 @john.smith hi",
    'export OPENAI_API_KEY=' + "sk-proj-" + 'abcdEFGH1234567890abcdef password: hunter22 "token": "abcdef123456" token: the unit',
    "rm -rf / && git push --force; git branch -D x; DROP TABLE users; the government shutdown",
    "Act now! 100% free. bitcoin hodling 1234567 and 2026 and 12345.6789 CA 94107 $1234567890 0012345",
    "The the end. He said the the same. It’s “delve”.",
  ]) console.log("  ", read(s(line)));
  void PARTS;
}
