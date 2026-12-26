// Puts font tables together into a file, and writes the small ones that change per build: colours and names.

const word = (out: number[], v: number) => out.push((v >>> 8) & 255, v & 255);
const long = (out: number[], v: number) => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);

export interface Paint { glyph: number; layers: [glyph: number, colour: number][] }
/** In a layer, this colour number means "whatever colour the text is". */
export const TEXT = 0xffff;

export function colourTables(paints: Paint[], palette: string[]): { COLR: Uint8Array; CPAL: Uint8Array } {
  const sorted = [...paints].sort((a, b) => a.glyph - b.glyph);
  const layers = sorted.flatMap((p) => p.layers);
  const colr: number[] = [];
  word(colr, 0); word(colr, sorted.length); long(colr, 14); long(colr, 14 + 6 * sorted.length); word(colr, layers.length);
  let first = 0;
  for (const p of sorted) { word(colr, p.glyph); word(colr, first); word(colr, p.layers.length); first += p.layers.length; }
  for (const [g, c] of layers) { word(colr, g); word(colr, c); }

  const cpal: number[] = [];
  word(cpal, 0); word(cpal, palette.length); word(cpal, 1); word(cpal, palette.length); long(cpal, 14); word(cpal, 0);
  for (const hex of palette) {
    const v = parseInt(hex.slice(1).padEnd(8, "f"), 16);
    cpal.push((v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255, v & 255);
  }
  return { COLR: Uint8Array.from(colr), CPAL: Uint8Array.from(cpal) };
}

export function nameTable(names: Map<number, string>): Uint8Array {
  const rows = [...names].filter(([, s]) => s).sort((a, b) => a[0] - b[0]);
  const head: number[] = [], text: number[] = [];
  word(head, 0); word(head, rows.length); word(head, 6 + 12 * rows.length);
  for (const [id, s] of rows) {
    word(head, 3); word(head, 1); word(head, 0x409); word(head, id); word(head, 2 * s.length); word(head, text.length);
    for (let i = 0; i < s.length; i++) word(text, s.charCodeAt(i));
  }
  return Uint8Array.from([...head, ...text]);
}

function checksum(b: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return s;
}

/** Eight letters and digits that change when any of these tables does. */
export function fingerprint(...tables: Uint8Array[]): string {
  let h = 0x811c9dc5;
  for (const t of tables) for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t[i], 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The same `head` table with another version number in it, and no checksum yet. */
export function withRevision(head: Uint8Array, version: number): Uint8Array {
  const out = head.slice(), v = new DataView(out.buffer);
  v.setUint32(4, Math.round(version * 65536));
  v.setUint32(8, 0);
  return out;
}

interface Table { data: Uint8Array; sum: number }

export function readTables(file: Uint8Array): Map<string, Table> {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength), out = new Map<string, Table>();
  for (let i = 0; i < v.getUint16(4); i++) {
    const p = 12 + 16 * i;
    out.set(String.fromCharCode(...file.subarray(p, p + 4)), { sum: v.getUint32(p + 4), data: file.subarray(v.getUint32(p + 8), v.getUint32(p + 8) + v.getUint32(p + 12)) });
  }
  return out;
}

export function writeFont(base: Map<string, Table>, extra: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const tables = new Map(base);
  for (const [tag, data] of Object.entries(extra)) tables.set(tag, { data, sum: checksum(data) });
  const tags = [...tables.keys()].sort();
  const n = tags.length, dir = 12 + 16 * n, pad = (x: number) => (x + 3) & ~3;
  const out = new Uint8Array(tags.reduce((s, t) => s + pad(tables.get(t)!.data.length), dir));
  const v = new DataView(out.buffer), log = Math.floor(Math.log2(n));
  v.setUint32(0, 0x00010000); v.setUint16(4, n); v.setUint16(6, 16 << log); v.setUint16(8, log); v.setUint16(10, 16 * n - (16 << log));
  let at = dir, sums = 0, headAt = 0;
  tags.forEach((t, i) => {
    const { data, sum } = tables.get(t)!, p = 12 + 16 * i;
    for (let k = 0; k < 4; k++) out[p + k] = t.charCodeAt(k);
    v.setUint32(p + 4, sum); v.setUint32(p + 8, at); v.setUint32(p + 12, data.length);
    out.set(data, at);
    if (t === "head") headAt = at;
    sums = (sums + sum) >>> 0;
    at += pad(data.length);
  });
  v.setUint32(headAt + 8, (0xb1b0afba - ((sums + checksum(out.subarray(0, dir))) >>> 0)) >>> 0);
  return out;
}
