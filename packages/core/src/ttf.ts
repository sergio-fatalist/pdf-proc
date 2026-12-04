/** Minimal TrueType reader: Unicode cmap (formats 4 and 12) and advance widths. */
export type TtfMetrics = { glyphOf(cp: number): number; advance(gid: number): number };

export function readTtf(data: Uint8Array): TtfMetrics {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tables = new Map<string, number>();
  const count = v.getUint16(4);
  for (let i = 0; i < count; i++) {
    const rec = 12 + i * 16;
    tables.set(String.fromCharCode(...data.subarray(rec, rec + 4)), v.getUint32(rec + 8));
  }
  const table = (tag: string) => {
    const off = tables.get(tag);
    if (off === undefined) throw new Error(`font has no ${tag} table`);
    return off;
  };

  const unitsPerEm = v.getUint16(table("head") + 18);
  const numHMetrics = v.getUint16(table("hhea") + 34);
  const hmtx = table("hmtx");
  const advance = (gid: number) => v.getUint16(hmtx + 4 * Math.min(gid, numHMetrics - 1)) / unitsPerEm;

  const cmap = table("cmap");
  let sub = -1;
  let best = -1;
  for (let i = 0; i < v.getUint16(cmap + 2); i++) {
    const platform = v.getUint16(cmap + 4 + i * 8);
    const encoding = v.getUint16(cmap + 6 + i * 8);
    const off = cmap + v.getUint32(cmap + 8 + i * 8);
    const format = v.getUint16(off);
    // Prefer full-repertoire format 12 (3,10), then BMP format 4 (3,1 or 0,x).
    const rank = format === 12 ? 2 : format === 4 && (platform === 3 || platform === 0) ? 1 : 0;
    if (rank > best && (platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) {
      best = rank;
      sub = off;
    }
  }
  if (sub < 0) throw new Error("font has no Unicode cmap");

  const glyphOf =
    v.getUint16(sub) === 12
      ? (cp: number) => {
          const groups = v.getUint32(sub + 12);
          for (let i = 0; i < groups; i++) {
            const g = sub + 16 + i * 12;
            const start = v.getUint32(g);
            if (cp >= start && cp <= v.getUint32(g + 4)) return v.getUint32(g + 8) + cp - start;
          }
          return 0;
        }
      : (cp: number) => {
          if (cp > 0xffff) return 0;
          const segX2 = v.getUint16(sub + 6);
          const ends = sub + 14;
          const starts = ends + segX2 + 2;
          const deltas = starts + segX2;
          const ranges = deltas + segX2;
          for (let i = 0; i < segX2; i += 2) {
            if (cp > v.getUint16(ends + i)) continue;
            const start = v.getUint16(starts + i);
            if (cp < start) return 0;
            const ro = v.getUint16(ranges + i);
            if (!ro) return (cp + v.getInt16(deltas + i)) & 0xffff;
            const gid = v.getUint16(ranges + i + ro + 2 * (cp - start));
            return gid ? (gid + v.getInt16(deltas + i)) & 0xffff : 0;
          }
          return 0;
        };

  return { glyphOf, advance };
}
