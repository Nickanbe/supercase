import type { Words } from "./tables";
import { chain, single } from "./tables";
import type { BaseInfo } from "./glyphs";

// GSUB lookup kinds.
export const SWAP = 1, SPLIT = 2, CONTEXT = 6, BACKWARDS = 8;

interface Lookup { kind: number; subs: Words[] }

const HELPERS = 256;

/** Collects every lookup and writes the GSUB table: the part of a font that swaps letters depending on what is around them. */
export class Rules {
  private all: Lookup[] = [];
  private nextStep = 0;
  private nextHelper = HELPERS;
  private helpers = new Map<string, number>();
  /** Lookups that run on all text, in this order. */
  private running: number[] = [];
  private switches = new Map<string, { lookups: number[]; label: number }>();

  /** A lookup that runs on all text. Steps run in the order they are added; `subs` may be filled in later. */
  step(kind: number, subs: Words[] = []): Lookup {
    const l = { kind, subs };
    if (this.nextStep >= HELPERS) throw new Error("Too many parts for one font");
    this.all[this.nextStep] = l;
    this.running.push(this.nextStep++);
    return l;
  }

  /** A lookup that runs only while the reader has font feature `tag` switched on. Design apps show `label` next to it; 0 means that it has no name. */
  onlyWhen(tag: string, label: number, kind: number, subs: Words[]): void {
    this.all[this.nextStep] = { kind, subs };
    const s = this.switches.get(tag) ?? { lookups: [], label };
    s.lookups.push(this.nextStep++);
    this.switches.set(tag, s);
  }

  /** A lookup used by other lookups. Asking for the same key twice returns the same one. */
  helper(key: string, kind: number, make: () => Words[]): number {
    let i = this.helpers.get(key);
    if (i === undefined) {
      i = this.nextHelper++;
      this.helpers.set(key, i);
      this.all[i] = { kind, subs: make() };
    }
    return i;
  }

  get count() {
    return { steps: this.nextStep, helpers: this.nextHelper - HELPERS };
  }

  write(base: BaseInfo["rules"]): Uint8Array {
    if (this.nextHelper > base.reserved) throw new Error("Too many rules for one font");
    const running = [...this.running].sort((a, b) => a - b);

    // Features. Our rules go under both calt and rclt: some editors switch calt off with ligatures, and leave rclt alone.
    interface Feature { tag: string; lookups: number[]; label?: number; from?: number }
    const ours: Feature[] = [{ tag: "calt", lookups: running }, { tag: "rclt", lookups: running }];
    for (const [tag, s] of this.switches) ours.push({ tag, lookups: s.lookups, label: s.label });
    const theirs: Feature[] = base.features.map(([tag, lookups], from) => ({ tag, from, lookups: lookups.map((l) => l + base.reserved) }));
    const used = new Set(base.scripts.flatMap((s) => s.langs.flatMap((l) => l.features)));
    const features = [...ours, ...theirs.filter((f) => used.has(f.from!))].sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

    const tag = (t: string) => [(t.charCodeAt(0) << 8) | t.charCodeAt(1), (t.charCodeAt(2) << 8) | t.charCodeAt(3)];
    const featureList: Words = [features.length];
    const bodies: Words = [];
    const bodyAt = 2 + 6 * features.length;
    for (const f of features) {
      const at = bodyAt + 2 * bodies.length;
      featureList.push(...tag(f.tag), at);
      bodies.push(f.label ? 4 + 2 * f.lookups.length : 0, f.lookups.length, ...f.lookups);
      if (f.label) bodies.push(0, f.label, 0, 0, 0, 0, 0); // the name design apps show next to the switch
    }
    featureList.push(...bodies);

    const scriptList: Words = [base.scripts.length];
    const scripts: Words = [];
    const scriptAt = 2 + 6 * base.scripts.length;
    for (const s of base.scripts) {
      scriptList.push(...tag(s.tag), scriptAt + 2 * scripts.length);
      const named = s.langs.filter((l) => l.tag);
      const head: Words = [], langs: Words = [];
      const langAt = 4 + 6 * named.length;
      for (const l of [s.langs[0], ...named]) {
        const at = langAt + 2 * langs.length;
        if (l.tag) head.push(...tag(l.tag), at);
        const mine = features.flatMap((f, i) => (f.from === undefined || l.features.includes(f.from) ? [i] : []));
        langs.push(0, 0xffff, mine.length, ...mine);
      }
      scripts.push(langAt, named.length, ...head, ...langs);
    }
    scriptList.push(...scripts);

    // Lookups: short headers up front, the long tables behind them, so the 64 KB limits are never reached.
    const total = base.reserved + base.offsets.length;
    const list: Words = [total, ...new Array<number>(total).fill(0)];
    const links: { at: number; table: Words }[] = [];
    const emptyAt = 2 * list.length;
    list.push(1, 0, 1, 8, ...single([[0, 0]]));
    for (let i = 0; i < base.reserved; i++) {
      const l = this.all[i];
      if (!l) { list[1 + i] = emptyAt; continue; }
      const subs = l.subs.length ? l.subs : [l.kind === CONTEXT ? chain([], [[0]], [[0]]) : single([[0, 0]])];
      const start = list.length, n = subs.length;
      list[1 + i] = 2 * start;
      list.push(7, 0, n);
      for (let k = 0; k < n; k++) list.push(2 * (3 + n + 4 * k));
      for (const table of subs) {
        links.push({ at: list.length, table });
        list.push(1, l.subs.length ? l.kind : l.kind === CONTEXT ? CONTEXT : SWAP, 0, 0);
      }
    }
    const bodyStart = 2 * list.length;
    base.offsets.forEach((o, i) => (list[1 + base.reserved + i] = bodyStart + o));
    const body = base.bytes!;
    for (let i = 0; i < body.length; i += 2) list.push((body[i] << 8) | (body[i + 1] ?? 0));
    if (bodyStart + Math.max(...base.offsets) > 0xffff) throw new Error("Too many rules for one font");

    const place = new Map<Words, number>();
    const extra: Words[] = [];
    let end = list.length;
    for (const { table } of links) if (!place.has(table)) {
      place.set(table, end);
      extra.push(table);
      end += table.length;
    }
    for (const { at, table } of links) {
      const o = 2 * (place.get(table)! - at);
      list[at + 2] = o >>> 16;
      list[at + 3] = o & 0xffff;
    }

    const headWords = 5;
    const head: Words = [1, 0, 2 * headWords, 2 * (headWords + scriptList.length), 2 * (headWords + scriptList.length + featureList.length)];
    const out = new Uint8Array(2 * (headWords + scriptList.length + featureList.length + end));
    let q = 0;
    for (const part of [head, scriptList, featureList, list, ...extra]) for (let i = 0; i < part.length; i++) {
      const v = part[i];
      out[q++] = v >>> 8;
      out[q++] = v & 255;
    }
    return out;
  }
}
