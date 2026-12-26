/** A plain zip file with nothing compressed. Fonts inside are already as small as they get. */
export function zip(files: Record<string, string | Uint8Array>): Uint8Array<ArrayBuffer> {
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const text = new TextEncoder(), parts: Uint8Array[] = [], index: Uint8Array[] = [];
  let at = 0;
  for (const [path, body] of Object.entries(files)) {
    const name = text.encode(path), data = typeof body === "string" ? text.encode(body) : body, sum = crc(data);
    const common = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x5c21, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true); };
    const head = new Uint8Array(30 + name.length), h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true); common(h, 4); head.set(name, 30);
    const row = new Uint8Array(46 + name.length), r = new DataView(row.buffer);
    r.setUint32(0, 0x02014b50, true); r.setUint16(4, 20, true); common(r, 6); r.setUint32(42, at, true); row.set(name, 46);
    parts.push(head, data); index.push(row); at += head.length + data.length;
  }
  const size = index.reduce((n, x) => n + x.length, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, index.length, true); e.setUint16(10, index.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let q = 0;
  for (const p of [...parts, ...index, end]) { out.set(p, q); q += p.length; }
  return out;
}
