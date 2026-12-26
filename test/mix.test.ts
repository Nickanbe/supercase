import { expect, test } from "vitest";
import { keep, linkOf, start, type Mix } from "../src/app/mix";
import { DEFAULTS, PARTS } from "../src/parts/index";

const on = (mix: Mix) => PARTS.map((p) => p.id).filter((id) => mix.on[id]);
/** Someone with everything saved: own words, and leave to put them online. */
const nick: Mix = { ...start(null, "").mix, on: Object.fromEntries(PARTS.map((p) => [p.id, ["cuss", "own", "slop"].includes(p.id)])), look: { cuss: "line", own: "bar" }, colour: { slop: "#ff0000", own: "#00ff00" }, words: "bitcoin, Project Falcon", wordsOnline: true, kind: "mono" };

test("a first visit starts with the usual parts, except your own words, and nothing of your own goes online", () => {
  const { mix } = start(null, "");
  expect(on(mix).sort()).toEqual(DEFAULTS.filter((id) => id !== "own").sort());
  expect([mix.words, mix.wordsOnline, mix.kind]).toEqual(["", false, "sans"]);
});

test("a link has the switches, looks and colours, and nothing about your own words", () => {
  expect(linkOf(nick)).toBe("#font=mono&mix=cuss.line,slop..ff0000");
  expect(linkOf({ ...nick, on: { own: true } })).toBe("#font=mono&mix=");
  expect(start(null, "#font=sans&mix=slop..FF2D3D").mix.colour.slop, "the menu knows this one as Red").toBe("#ff2d3d");
});

test("somebody else's link shows their mix, and leaves your own words out until you switch them on", () => {
  const saved = keep(nick);
  for (const link of ["#font=sans&mix=cuss.bar,own,numbers", "#font=sans&mix=cuss.bar,own.blur.123456,numbers", "#font=sans&mix=cuss.bar%2Cnumbers"]) {
    const { mix, mine } = start(saved, link);
    expect.soft(mine, link).toBe(false);
    expect.soft(on(mix), link).toEqual(["cuss", "numbers"]);
    // The same as for someone who never saved anything, apart from the words waiting in their box.
    expect.soft({ ...mix, words: "" }, link).toEqual(start(null, link).mix);
    expect.soft([mix.words, mix.wordsOnline, mix.kind], link).toEqual(["bitcoin, Project Falcon", false, "sans"]);
  }
});

test("without words of your own, their switch is off, and so is leave to put them online", () => {
  const link = linkOf(nick);
  for (const words of ["", " , ", "\n"]) for (const at of ["", link]) expect.soft(start(keep({ ...nick, words }), at, link).mix, words + at).toMatchObject({ on: { cuss: true, own: false }, wordsOnline: false });
  expect(start(keep(nick), "").mix).toMatchObject({ on: { cuss: true, own: true }, wordsOnline: true });
});

test("your own link is still yours after a reload, and nowhere else", () => {
  const link = linkOf(nick);
  for (const at of [link, ""]) expect.soft(start(keep(nick), at, link), at).toEqual({ mix: nick, mine: true });
  // Even when the address bar could not keep up.
  expect(start(keep(nick), "#font=sans&mix=spam", "#font=sans&mix=spam")).toEqual({ mix: nick, mine: true });
  // The same link in a new tab may come from anyone.
  for (const own of [null, "", "#font=sans&mix=spam"]) {
    const { mix, mine } = start(keep(nick), link, own);
    expect.soft([mine, mix.on.own, mix.wordsOnline, mix.on.cuss, mix.look.cuss], String(own)).toEqual([false, false, false, true, "line"]);
  }
  // Nothing saved, so all there is to go by is the link.
  expect(on(start(null, link, link).mix)).toEqual(["cuss", "slop"]);
});

test("an older tab can't bring back words that were cleared, or leave to put them online", () => {
  const cleared = keep({ ...nick, words: "", wordsOnline: false }), read = (kept: string) => start(kept, "").mix;
  expect(read(keep(nick, cleared))).toMatchObject({ words: "", wordsOnline: false, on: { cuss: true, own: false } });
  // Other words since then: the older tab saves its switches, and leaves those words and that permission alone.
  expect(read(keep(nick, keep({ ...nick, words: "zebra", wordsOnline: false })))).toMatchObject({ words: "zebra", wordsOnline: false });
  expect(read(keep({ ...nick, wordsOnline: false }, keep(nick)))).toMatchObject({ words: nick.words, wordsOnline: false });
  expect(read(keep(nick, keep(nick)))).toEqual(nick);
  // Someone deleted everything this browser kept while the tab was open.
  expect(keep(nick, null)).not.toMatch(/bitcoin|Falcon/);
  for (const broken of ["", "nonsense", "[]", "null"]) expect.soft(keep(nick, broken), broken).not.toMatch(/bitcoin|Falcon/);
});

test("a link makes the same mix for whoever opens it", () => {
  for (const p of PARTS.filter((p) => p.id !== "own")) for (const look of p.looks) for (const colour of p.colour ? [undefined, "#12ab9f"] : [undefined]) {
    const mix: Mix = { ...start(null, "").mix, on: { [p.id]: true }, look: { [p.id]: look }, colour: colour ? { [p.id]: colour } : {} }, got = start(null, linkOf(mix)).mix;
    expect.soft(on(got), linkOf(mix)).toEqual([p.id]);
    expect.soft([got.look[p.id] ?? p.looks[0], got.colour[p.id]], linkOf(mix)).toEqual([look, colour]);
  }
});

test("broken or hostile settings and links do no harm", () => {
  const usual = start(null, "").mix;
  for (const saved of ["", "nonsense", "null", "[]", "42", '{"on":null,"look":7,"colour":[],"words":{},"name":"from an older version","kind":"x","wordsOnline":"yes"}', '{"look":{"cuss":"explode"},"colour":{"cuss":"red;x:url(//evil)"},"on":{"cuss":"yes","evil":true}}']) expect.soft(start(saved, "").mix, saved).toEqual(usual);
  expect(start(JSON.stringify({ words: "x".repeat(50_000) }), "").mix.words).toHaveLength(20_000);
  expect(on(start(null, "#font=evil&mix=__proto__,constructor.blur,cuss.explode.zzzzzz,,.,cuss2").mix)).toEqual(["cuss"]);
  expect(start(null, "#mix=cuss.explode.zzzzzz").mix).toMatchObject({ look: {}, colour: {}, kind: "sans" });
});
