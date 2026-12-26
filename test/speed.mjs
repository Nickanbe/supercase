// How long one keystroke takes in a very long paragraph: with the usual parts, with code colours as well, and with no rules at all.
// Run it on its own, because anything else that keeps the computer busy makes the numbers worse.
import { chromium, firefox, webkit } from "playwright";
import { open, wearing } from "./site.mjs";

const words = "the quick brown fox should have been there by the time we got to the end of it and I think that is what they said about the report from last week because nobody had told them that it was not going to be ready before the end of the day so we all went home".split(" ");
const USUAL = "#font=sans&mix=secrets,private,cuss,danger,typos,slop,spam,numbers";
const KINDS = [["no rules", USUAL, '"calt" 0, "rclt" 0'], ["the usual parts", USUAL, "normal"], ["and code colours", `${USUAL},code`, "normal"]];
await Promise.all(Object.entries({ chromium, webkit, firefox }).map(async ([name, type]) => {
  const b = await type.launch(), rows = [];
  for (const [what, hash, features] of KINDS) {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await open(p, { hash, complain: (m) => console.log(name, m) });
    const times = await p.evaluate(({ words, features }) => {
      const el = document.createElement("textarea"), middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
      el.style.cssText = "position:fixed;inset:0;font-size:16px;z-index:9";
      el.style.fontFamily = document.querySelector("#text").style.fontFamily; el.style.fontFeatureSettings = features;
      document.body.append(el);
      return [2000, 20000].map((size) => {
        let text = "";
        for (let i = 0; text.length < size; i++) text += words[(i * 7 + (i >> 4)) % words.length] + " ";
        el.value = text; void el.scrollHeight;
        const time = (at) => middle(Array.from({ length: 15 }, () => { const t = performance.now(); el.setRangeText("e", at, at); void el.scrollHeight; return performance.now() - t; }));
        return [size, time(el.value.length), time(size >> 1)];
      });
    }, { words, features });
    await wearing(p, "body > textarea");
    for (const [size, end, middle] of times) rows.push([size, `${name.padEnd(9)} ${`${size} letters, ${what}`.padEnd(32)} at the end ${end.toFixed(1)} ms, in the middle ${middle.toFixed(1)} ms`]);
    await p.close();
  }
  console.log(rows.sort((a, b) => a[0] - b[0]).map((r) => r[1]).join("\n"));
  await b.close();
}));
