import type { Box, Gray, Subpath } from "./engine.ts";
import type { Stage } from "./types.ts";

// Placement from PDF Stamping (stamper/core.py): constants, stages and candidate ordering kept identical.
export const STAMP_WIDTH_PT = 130;
export const STAMP_HEIGHT_PT = 47;
const RENDER_DPI = 60;
const INK_THRESHOLD = 247;
const EDGE_MARGIN_PT = 18;
const SEARCH_STEP_PT = 7;
const MAX_OCCUPANCY = 0.1;
const MAX_OCCUPANCY_RELAXED = 0.2;
const BATCH = 120;

export type Placement = { x0: number; y0: number; x1: number; y1: number; stage: Stage };

// Python round(): half to even.
function pyRound(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

// numpy's float64 sum: equal-coverage ties are decided by its rounding, so mirror it exactly.
function pairwiseSum(a: Float64Array, off: number, n: number): number {
  if (n < 8) {
    let res = 0;
    for (let i = 0; i < n; i++) res += a[off + i];
    return res;
  }
  if (n <= 128) {
    const r = [0, 1, 2, 3, 4, 5, 6, 7].map((j) => a[off + j]);
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j++) r[j] += a[off + i + j];
    let res = r[0] + r[1] + (r[2] + r[3]) + (r[4] + r[5] + (r[6] + r[7]));
    for (; i < n; i++) res += a[off + i];
    return res;
  }
  let n2 = Math.floor(n / 2);
  n2 -= n2 % 8;
  return pairwiseSum(a, off, n2) + pairwiseSum(a, off + n2, n - n2);
}

function integral(mask: Uint8Array, w: number, h: number): Int32Array {
  const iw = w + 1;
  const out = new Int32Array(iw * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += mask[y * w + x];
      out[(y + 1) * iw + x + 1] = out[y * iw + x + 1] + row;
    }
  }
  return out;
}

function rectSum(ii: Int32Array, iw: number, x0: number, y0: number, x1: number, y1: number): number {
  return ii[y1 * iw + x1] - ii[y0 * iw + x1] - ii[y1 * iw + x0] + ii[y0 * iw + x0];
}

function fill(mask: Uint8Array, w: number, y0: number, y1: number, x0: number, x1: number) {
  for (let y = y0; y < y1; y++) mask.fill(1, y * w + x0, y * w + x1);
}

/** Long thin vector strokes (table rules) that the stamp may cross; display coordinates. */
function vectorLineMask(paths: Subpath[], w: number, h: number, sx: number, sy: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const segments: Box[] = [];
  const rects: Box[] = [];
  for (const { points, closed, curved } of paths) {
    // A closed axis-aligned quadrilateral is an "re" rectangle (PDFium may repeat the start point).
    const pts = closed && points.length === 5 && points[4][0] === points[0][0] && points[4][1] === points[0][1] ? points.slice(0, 4) : points;
    const isRect = !curved && closed && pts.length === 4 && pts.every((p, i) => {
      const q = pts[(i + 1) % 4];
      return p[0] === q[0] || p[1] === q[1];
    });
    if (isRect) {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      rects.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    } else if (!curved) {
      for (let i = 1; i < points.length; i++) segments.push([points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]]);
    }
  }

  for (const [ax, ay, bx, by] of segments) {
    const x0 = pyRound(Math.min(ax, bx) * sx);
    const x1 = pyRound(Math.max(ax, bx) * sx);
    const y0 = pyRound(Math.min(ay, by) * sy);
    const y1 = pyRound(Math.max(ay, by) * sy);
    if (Math.abs(x1 - x0) >= 20 * sx && Math.abs(y1 - y0) <= 3 * sy) {
      const yy = Math.max(0, Math.min(h - 1, Math.floor((y0 + y1) / 2)));
      const xa = Math.max(0, x0);
      const xb = Math.min(w, x1 + 1);
      if (xb > xa) fill(mask, w, Math.max(0, yy - 1), Math.min(h, yy + 2), xa, xb);
    } else if (Math.abs(y1 - y0) >= 20 * sy && Math.abs(x1 - x0) <= 3 * sx) {
      const xx = Math.max(0, Math.min(w - 1, Math.floor((x0 + x1) / 2)));
      const ya = Math.max(0, y0);
      const yb = Math.min(h, y1 + 1);
      if (yb > ya) fill(mask, w, ya, yb, Math.max(0, xx - 1), Math.min(w, xx + 2));
    }
  }
  for (const [rx0, ry0, rx1, ry1] of rects) {
    const x0 = Math.max(0, Math.trunc(rx0 * sx));
    const x1 = Math.min(w, Math.trunc(rx1 * sx) + 1);
    const y0 = Math.max(0, Math.trunc(ry0 * sy));
    const y1 = Math.min(h, Math.trunc(ry1 * sy) + 1);
    if (x1 <= x0 || y1 <= y0) continue;
    if (x1 - x0 >= 20 * sx && y1 - y0 <= 3 * sy) {
      const my = Math.floor((y0 + y1) / 2);
      fill(mask, w, Math.max(0, my - 1), Math.min(h, my + 2), x0, x1);
    } else if (y1 - y0 >= 20 * sy && x1 - x0 <= 3 * sx) {
      const mx = Math.floor((x0 + x1) / 2);
      fill(mask, w, y0, y1, Math.max(0, mx - 1), Math.min(w, mx + 2));
    }
  }
  return mask;
}

/** Finds a stamp-sized area in display coordinates: empty, then crossing rules, then 10% and 20% occupancy. */
export type PageInput = {
  /** Display size in points. */
  width: number;
  height: number;
  /** Grayscale render at RENDER_DPI. */
  gray: Gray;
  paths: Subpath[];
  spans: Box[];
};

export const RENDER_ZOOM = RENDER_DPI / 72;

export function findFreeSpace(page: PageInput): Placement | null {
  const { width, height, data: samples } = page.gray;
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) ink[i] = samples[i] < INK_THRESHOLD ? 1 : 0;

  const sx = width / page.width;
  const sy = height / page.height;
  const stampW = Math.ceil(STAMP_WIDTH_PT * sx);
  const stampH = Math.ceil(STAMP_HEIGHT_PT * sy);
  const edgeX = Math.ceil(EDGE_MARGIN_PT * sx);
  const edgeY = Math.ceil(EDGE_MARGIN_PT * sy);
  const stepX = Math.max(1, pyRound(SEARCH_STEP_PT * sx));
  const stepY = Math.max(1, pyRound(SEARCH_STEP_PT * sy));
  if (stampW + 2 * edgeX > width || stampH + 2 * edgeY > height) return null;

  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = edgeX; x < width - edgeX - stampW + 1; x += stepX) xs.push(x);
  for (let y = edgeY; y < height - edgeY - stampH + 1; y += stepY) ys.push(y);
  if (!xs.length || !ys.length) return null;

  const lines = vectorLineMask(page.paths, width, height, sx, sy);
  const raw = new Uint8Array(width * height);
  for (let i = 0; i < raw.length; i++) raw[i] = ink[i] & (lines[i] ^ 1);
  // 3x3 max filter (Pillow MaxFilter(3)).
  const nonLine = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let dy = -1; dy <= 1 && !v; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < width && raw[yy * width + xx]) {
            v = 1;
            break;
          }
        }
      }
      nonLine[y * width + x] = v;
    }
  }

  const iw = width + 1;
  const totalII = integral(ink, width, height);
  const nonLineII = integral(nonLine, width, height);

  const n = xs.length * ys.length;
  const fx = new Int32Array(n);
  const fy = new Int32Array(n);
  const total = new Float64Array(n);
  const nonLineOcc = new Float64Array(n);
  const local = new Float64Array(n);
  const area = stampW * stampH;
  const padX = Math.trunc(10 * sx);
  const padY = Math.trunc(10 * sy);
  let k = 0;
  for (const y of ys) {
    for (const x of xs) {
      fx[k] = x;
      fy[k] = y;
      // numpy computes these ratios in float32.
      total[k] = Math.fround(rectSum(totalII, iw, x, y, x + stampW, y + stampH) / area);
      nonLineOcc[k] = Math.fround(rectSum(nonLineII, iw, x, y, x + stampW, y + stampH) / area);
      const lx0 = Math.max(0, x - padX);
      const ly0 = Math.max(0, y - padY);
      const lx1 = Math.min(width, x + stampW + padX);
      const ly1 = Math.min(height, y + stampH + padY);
      local[k] = rectSum(nonLineII, iw, lx0, ly0, lx1, ly1) / Math.max(1, (lx1 - lx0) * (ly1 - ly0));
      k++;
    }
  }

  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) =>
      nonLineOcc[a] - nonLineOcc[b] || local[a] - local[b] || total[a] - total[b] || fy[b] - fy[a] || fx[b] - fx[a],
  );

  const spans = page.spans;
  const textCache = new Float64Array(n).fill(-1);
  const areas = new Float64Array(spans.length);
  const coverage = (i: number): number => {
    if (textCache[i] >= 0) return textCache[i];
    const rx0 = fx[i] / sx;
    const ry0 = fy[i] / sy;
    const rx1 = (fx[i] + stampW) / sx;
    const ry1 = (fy[i] + stampH) / sy;
    spans.forEach((s, j) => {
      areas[j] = Math.max(0, Math.min(rx1, s[2]) - Math.max(rx0, s[0])) * Math.max(0, Math.min(ry1, s[3]) - Math.max(ry0, s[1]));
    });
    const covered = pairwiseSum(areas, 0, areas.length);
    return (textCache[i] = Math.min(1, covered / Math.max(1e-12, (rx1 - rx0) * (ry1 - ry0))));
  };

  const f32 = Math.fround;
  const stages: [Stage, (i: number) => boolean, number][] = [
    ["EMPTY", (i) => total[i] === 0, 0],
    ["LINES_ALLOWED", (i) => nonLineOcc[i] === 0, 0],
    ["OCCUPANCY_10", (i) => nonLineOcc[i] <= f32(MAX_OCCUPANCY), MAX_OCCUPANCY],
    ["OCCUPANCY_20", (i) => nonLineOcc[i] <= f32(MAX_OCCUPANCY_RELAXED), MAX_OCCUPANCY_RELAXED],
  ];

  for (const [stage, inStage, maxText] of stages) {
    const pool = order.filter(inStage);
    for (let start = 0; start < pool.length; start += BATCH) {
      const accepted = pool.slice(start, start + BATCH).filter((i) => coverage(i) <= maxText);
      if (!accepted.length) continue;
      accepted.sort(
        (a, b) =>
          textCache[a] - textCache[b] ||
          nonLineOcc[a] - nonLineOcc[b] ||
          local[a] - local[b] ||
          total[a] - total[b] ||
          fy[b] - fy[a] ||
          fx[b] - fx[a],
      );
      const win = accepted[0];
      return {
        x0: fx[win] / sx,
        y0: fy[win] / sy,
        x1: (fx[win] + stampW) / sx,
        y1: (fy[win] + stampH) / sy,
        stage,
      };
    }
  }
  return null;
}
