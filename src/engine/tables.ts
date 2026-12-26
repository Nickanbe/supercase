// The handful of OpenType table shapes Supercase needs, each written as a list of 16-bit numbers.
// Offsets inside a table count bytes from the start of that table, so every table here can be placed anywhere.

export type Words = number[];
/** Run helper lookup `[1]` on the glyph at position `[0]` of the matched text. */
export type Act = [position: number, lookup: number];

const LIMIT = 65000;

export function coverage(gids: Iterable<number>): Words {
  const list = [...new Set(gids)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const g of list) {
    const last = runs[runs.length - 1];
    if (last && last[1] === g - 1) last[1] = g;
    else runs.push([g, g]);
  }
  if (3 * runs.length >= list.length) return [1, list.length, ...list];
  const out = [2, runs.length];
  let seen = 0;
  for (const [a, b] of runs) {
    out.push(a, b, seen);
    seen += b - a + 1;
  }
  return out;
}

function classDef(classes: number[][]): Words {
  const pairs = classes.flatMap((gids, i) => [...new Set(gids)].map((g): [number, number] => [g, i + 1])).sort((a, b) => a[0] - b[0]);
  const runs: [number, number, number][] = [];
  for (const [g, c] of pairs) {
    const last = runs[runs.length - 1];
    if (last && last[1] === g) throw new Error("A letter is in two classes at once"); // only one of them would count
    if (last && last[1] === g - 1 && last[2] === c) last[1] = g;
    else runs.push([g, g, c]);
  }
  return [2, runs.length, ...runs.flat()];
}

/** Swap one glyph for another. */
export function single(pairs: [from: number, to: number][]): Words {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const from = sorted.map((p) => p[0]);
  const shifts = new Set(sorted.map(([a, b]) => (b - a) & 0xffff));
  if (shifts.size === 1) return [1, 6, [...shifts][0], ...coverage(from)];
  return [2, 6 + 2 * from.length, from.length, ...sorted.map((p) => p[1]), ...coverage(from)];
}

/** Swap one glyph for several. */
export function multiple(pairs: [from: number, to: number[]][]): Words {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const cov = coverage(sorted.map((p) => p[0]));
  const out = [1, 6 + 2 * sorted.length, sorted.length];
  let at = 6 + 2 * sorted.length + 2 * cov.length;
  for (const [, to] of sorted) {
    out.push(at);
    at += 2 + 2 * to.length;
  }
  out.push(...cov);
  for (const [, to] of sorted) out.push(to.length, ...to);
  return out;
}

/** Collects coverage tables behind a header, writing each distinct one only once. */
function tail(headWords: number) {
  const at = new Map<string, number>(), known = new Map<number[], number>();
  const words: Words = [];
  return {
    words,
    offset(gids: number[]): number {
      let o = known.get(gids); // a rule for 64 letters in a row asks for the same letters 64 times
      if (o !== undefined) return o;
      const cov = coverage(gids);
      const key = cov.join();
      o = at.get(key);
      if (o === undefined) {
        o = 2 * (headWords + words.length);
        at.set(key, o);
        for (const w of cov) words.push(w);
      }
      known.set(gids, o);
      return o;
    },
  };
}

/** Match `before`, `input` and `after` in reading order, then act on the input. No acts means "leave this alone and move on". */
export function chain(before: number[][], input: number[][], after: number[][] = [], acts: Act[] = []): Words {
  const t = tail(5 + before.length + input.length + after.length + 2 * acts.length);
  const put = (sets: number[][]) => [sets.length, ...sets.map((s) => t.offset(s))];
  const head = [3, ...put([...before].reverse()), ...put(input), ...put(after), acts.length, ...acts.flat()];
  return [...head, ...t.words];
}

/** Works from the end of the line back to the start: swap a glyph when `after` follows it and `before` comes before it. */
export function backwards(pairs: [from: number, to: number][], after: number[][] = [], before: number[][] = []): Words {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const t = tail(5 + before.length + after.length + sorted.length);
  const cov = t.offset(sorted.map((p) => p[0]));
  const back = [...before].reverse().map((s) => t.offset(s)), look = after.map((s) => t.offset(s));
  return [1, cov, back.length, ...back, look.length, ...look, sorted.length, ...sorted.map((p) => p[1]), ...t.words];
}

export interface Rule {
  seq: number[];
  before?: number[];
  /** How many glyphs at the end of `seq` are only looked at, not used up. */
  peek?: number;
  /** What must follow `seq`, in the classes of `ahead`. A rule has `peek` or `after`, never both. */
  after?: number[];
  acts: Act[];
}

/**
 * Many rules at once. Glyphs are sorted into classes; each rule is a row of class numbers. Earlier rules win.
 * `back` and `ahead` give what comes before and after its own classes, so those can overlap with the ones in `seq`.
 */
export function classRules(classes: number[][], rules: Rule[], { back, ahead }: { back?: number[][]; ahead?: number[][] } = {}): Words[] {
  if (!rules.length) return [];
  if (rules.some((r) => (ahead ? r.peek : r.after))) throw new Error("A rule looks ahead in the wrong classes");
  const n = classes.length + 1;
  const def = classDef(classes), backDef = back ? classDef(back) : [], aheadDef = ahead ? classDef(ahead) : [];
  const fixed = 2 * (6 + n + def.length + backDef.length + aheadDef.length);
  const words = (r: Rule) => 4 + (r.before?.length ?? 0) + r.seq.length - 1 + (r.after?.length ?? 0) + 2 * r.acts.length;
  const starts: Rule[][] = Array.from({ length: n }, () => []);
  for (const r of rules) starts[r.seq[0]].push(r);

  interface Chunk { first: number; rules: Rule[]; bytes: number }
  const chunks: Chunk[] = [];
  starts.forEach((list, first) => {
    let cur: Chunk | undefined;
    for (const r of list) {
      const add = 2 + 2 * words(r);
      if (!cur || cur.bytes + add > LIMIT - fixed) chunks.push((cur = { first, rules: [], bytes: 2 }));
      cur.rules.push(r);
      cur.bytes += add;
    }
  });

  const out: Words[] = [];
  const write = (group: Chunk[]) => {
    const cov = coverage(group.flatMap((c) => classes[c.first - 1]));
    const covAt = 2 * (6 + n), defAt = covAt + 2 * cov.length, backAt = defAt + 2 * def.length, aheadAt = backAt + 2 * backDef.length;
    const table: Words = [2, covAt, back ? backAt : defAt, defAt, ahead ? aheadAt : defAt, n, ...new Array<number>(n).fill(0), ...cov, ...def, ...backDef, ...aheadDef];
    for (const c of group) {
      const start = table.length;
      table[6 + c.first] = 2 * start;
      let at = 1 + c.rules.length;
      table.push(c.rules.length);
      for (const r of c.rules) {
        table.push(2 * at);
        at += words(r);
      }
      for (const r of c.rules) {
        const used = r.seq.length - (r.peek ?? 0), back = [...(r.before ?? [])].reverse();
        const after = r.after ?? r.seq.slice(used);
        table.push(back.length, ...back, used, ...r.seq.slice(1, used), after.length, ...after, r.acts.length);
        for (const a of r.acts) table.push(a[0], a[1]);
      }
    }
    out.push(table);
  };
  let group: Chunk[] = [], size = fixed;
  for (const c of chunks) {
    const extra = c.bytes + 6 * classes[c.first - 1].length;
    if (group.length && (size + extra > LIMIT || group[group.length - 1].first === c.first)) {
      write(group);
      group = [];
      size = fixed;
    }
    group.push(c);
    size += extra;
  }
  write(group);
  return out;
}
