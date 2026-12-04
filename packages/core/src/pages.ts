import { StampError } from "./types.ts";

const TOKEN = /^(\d+)(?:\s*-\s*(\d+))?$/;

/** Syntax check only, for UI validation before the page count is known. */
export function isPageSpec(spec: string): boolean {
  const s = spec.trim();
  if (!s) return true;
  return s.split(",").every((t) => TOKEN.test(t.trim()));
}

/** Parses "1-3, 5, 8-12" into sorted unique 1-based pages; empty spec means all pages (null). */
export function parsePages(spec: string | null | undefined, pageCount: number): number[] | null {
  if (spec == null || !spec.trim()) return null;
  const pages = new Set<number>();
  for (const raw of spec.split(",")) {
    const m = TOKEN.exec(raw.trim());
    if (!m) throw new StampError("BAD_PAGES");
    const start = Number(m[1]);
    const end = m[2] === undefined ? start : Number(m[2]);
    if (start < 1 || end < start || end > pageCount) {
      throw new StampError("PAGES_OUT_OF_RANGE", { max: pageCount });
    }
    for (let p = start; p <= end; p++) pages.add(p);
  }
  return [...pages].sort((a, b) => a - b);
}
