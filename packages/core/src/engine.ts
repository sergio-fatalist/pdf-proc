import { init, type WrappedPdfiumModule } from "@embedpdf/pdfium";
import { StampError } from "./types.ts";

// PDFium C API wrapper (via @embedpdf/pdfium). Coordinates returned to callers are "display" points:
// page box with /Rotate applied, origin top-left, y down.

let lib: WrappedPdfiumModule | null = null;

/** Loads PDFium once per process/worker; the wasm bytes come from the host app (file, asset, embedded). */
export async function initEngine(wasmBinary: Uint8Array): Promise<void> {
  if (lib) return;
  lib = await init({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) as ArrayBuffer });
  lib.PDFiumExt_Init();
}

export function pdfium(): WrappedPdfiumModule {
  if (!lib) throw new Error("PDF engine is not initialized: call initEngine() first");
  return lib;
}

// HEAPU8 is exported by the Emscripten module but missing from the typings; re-read it after memory growth.
const heap = () => (pdfium().pdfium as unknown as { HEAPU8: Uint8Array }).HEAPU8;
const view = () => new DataView(heap().buffer);

/** Runs fn with a zeroed scratch buffer of n bytes in wasm memory. */
function withScratch<T>(n: number, fn: (ptr: number) => T): T {
  const p = pdfium();
  const ptr = p.pdfium.wasmExports.malloc(n);
  heap().fill(0, ptr, ptr + n);
  try {
    return fn(ptr);
  } finally {
    p.pdfium.wasmExports.free(ptr);
  }
}

const f32 = (ptr: number, i = 0) => view().getFloat32(ptr + 4 * i, true);

export type Matrix = [number, number, number, number, number, number];
export const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
export const invert = (m: Matrix): Matrix => {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
};
export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export type Doc = { handle: number; dataPtr: number };

export function openDocument(bytes: Uint8Array): Doc {
  const p = pdfium();
  const dataPtr = p.pdfium.wasmExports.malloc(bytes.length);
  heap().set(bytes, dataPtr);
  const handle = p.FPDF_LoadMemDocument64(dataPtr, bytes.length, "");
  if (!handle) {
    const err = p.FPDF_GetLastError();
    p.pdfium.wasmExports.free(dataPtr);
    throw new StampError(err === 4 ? "ENCRYPTED" : "NOT_PDF"); // FPDF_ERR_PASSWORD
  }
  return { handle, dataPtr };
}

export function closeDocument(doc: Doc) {
  const p = pdfium();
  p.FPDF_CloseDocument(doc.handle);
  p.pdfium.wasmExports.free(doc.dataPtr);
}

export const pageCount = (doc: Doc) => pdfium().FPDF_GetPageCount(doc.handle);

export function saveDocument(doc: Doc): Uint8Array {
  const p = pdfium();
  const writer = p.PDFiumExt_OpenFileWriter();
  try {
    if (!p.PDFiumExt_SaveAsCopy(doc.handle, writer)) throw new Error("PDF save failed");
    const size = p.PDFiumExt_GetFileWriterSize(writer);
    return withScratch(size, (ptr) => {
      p.PDFiumExt_GetFileWriterData(writer, ptr, size);
      return heap().slice(ptr, ptr + size);
    });
  } finally {
    p.PDFiumExt_CloseFileWriter(writer);
  }
}

export type Page = {
  handle: number;
  /** Display size in points. */
  width: number;
  height: number;
  /** PDF user space -> display. */
  toDisplay: Matrix;
};

export function loadPage(doc: Doc, index: number): Page {
  const p = pdfium();
  const handle = p.FPDF_LoadPage(doc.handle, index);
  if (!handle) throw new Error(`cannot load page ${index + 1}`);
  // PDFium renders the crop box (clipped to the media box).
  const [x0, y0, x1, y1] = withScratch(16, (ptr) => {
    p.FPDF_GetPageBoundingBox(handle, ptr);
    return [f32(ptr, 0), f32(ptr, 3), f32(ptr, 2), f32(ptr, 1)]; // FS_RECTF: left, top, right, bottom
  });
  const w = x1 - x0;
  const h = y1 - y0;
  const unrotated: Matrix = [1, 0, 0, -1, -x0, y1];
  const rotation = ((p.FPDFPage_GetRotation(handle) % 4) + 4) % 4;
  const rot: Matrix[] = [
    [1, 0, 0, 1, 0, 0],
    [0, 1, -1, 0, h, 0],
    [-1, 0, 0, -1, w, h],
    [0, -1, 1, 0, 0, w],
  ];
  const odd = rotation % 2 === 1;
  return { handle, width: odd ? h : w, height: odd ? w : h, toDisplay: mul(unrotated, rot[rotation]) };
}

export const closePage = (page: Page) => pdfium().FPDF_ClosePage(page.handle);

export type Gray = { width: number; height: number; data: Uint8Array };

/** Renders the page (with annotations) to an 8-bit grayscale bitmap at the given zoom. */
export function renderGray(page: Page, zoom: number): Gray {
  const p = pdfium();
  // Same pixel size rule as MuPDF (fz_round_rect), which the placement grid was tuned with.
  const width = Math.max(1, Math.ceil(page.width * zoom - 0.001));
  const height = Math.max(1, Math.ceil(page.height * zoom - 0.001));
  const bitmap = p.FPDFBitmap_CreateEx(width, height, 1 /* FPDFBitmap_Gray */, 0, 0);
  try {
    p.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
    p.FPDF_RenderPageBitmap(bitmap, page.handle, 0, 0, width, height, 0, 0x01 /* FPDF_ANNOT */);
    const stride = p.FPDFBitmap_GetStride(bitmap);
    const buf = p.FPDFBitmap_GetBuffer(bitmap);
    const src = heap();
    const data = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) data.set(src.subarray(buf + y * stride, buf + y * stride + width), y * width);
    return { width, height, data };
  } finally {
    p.FPDFBitmap_Destroy(bitmap);
  }
}

export type Box = [number, number, number, number];
export type Subpath = { points: [number, number][]; closed: boolean; curved: boolean };

/** Vector path geometry of page content (form XObjects included), display coordinates. */
export function pathGeometry(page: Page): Subpath[] {
  const p = pdfium();
  const out: Subpath[] = [];
  const objMatrix = (obj: number): Matrix =>
    withScratch(24, (ptr) => (p.FPDFPageObj_GetMatrix(obj, ptr) ? ([0, 1, 2, 3, 4, 5].map((i) => f32(ptr, i)) as Matrix) : [1, 0, 0, 1, 0, 0]));

  const visit = (obj: number, parent: Matrix, depth: number) => {
    const type = p.FPDFPageObj_GetType(obj);
    if (type === 5 /* FORM */ && depth < 16) {
      const m = mul(objMatrix(obj), parent);
      const n = p.FPDFFormObj_CountObjects(obj);
      for (let i = 0; i < n; i++) visit(p.FPDFFormObj_GetObject(obj, i), m, depth + 1);
      return;
    }
    if (type !== 2 /* PATH */) return;
    const m = mul(objMatrix(obj), parent);
    let cur: Subpath | null = null;
    const n = p.FPDFPath_CountSegments(obj);
    withScratch(8, (pt) => {
      for (let i = 0; i < n; i++) {
        const seg = p.FPDFPath_GetPathSegment(obj, i);
        p.FPDFPathSegment_GetPoint(seg, pt, pt + 4);
        const xy = apply(m, f32(pt, 0), f32(pt, 1));
        const kind = p.FPDFPathSegment_GetType(seg); // 0 line, 1 bezier, 2 move
        if (kind === 2 || !cur) {
          cur = { points: [xy], closed: false, curved: false };
          out.push(cur);
        } else {
          if (kind === 1) cur.curved = true;
          cur.points.push(xy);
        }
        if (p.FPDFPathSegment_GetClose(seg)) cur.closed = true;
      }
    });
  };

  const n = p.FPDFPage_CountObjects(page.handle);
  for (let i = 0; i < n; i++) visit(p.FPDFPage_GetObject(page.handle, i), page.toDisplay, 0);
  return out;
}

/** Boxes of non-blank text spans (consecutive chars of one line with the same font, size and color). */
export function textSpans(page: Page): Box[] {
  const p = pdfium();
  const text = p.FPDFText_LoadPage(page.handle);
  if (!text) return [];
  const spans: Box[] = [];
  try {
    const n = p.FPDFText_CountChars(text);
    withScratch(64, (buf) => {
      let box: Box | null = null;
      let key = "";
      let ink = false;
      const end = () => {
        if (box && ink && box[2] > box[0] && box[3] > box[1]) spans.push(box);
        box = null;
        ink = false;
        key = "";
      };
      for (let i = 0; i < n; i++) {
        const cp = p.FPDFText_GetUnicode(text, i);
        if (cp === 10 || cp === 13 || p.FPDFText_IsGenerated(text, i) === 1) {
          end();
          continue;
        }
        if (!p.FPDFText_GetLooseCharBox(text, i, buf)) continue;
        const [l, t, r, b] = [f32(buf, 0), f32(buf, 1), f32(buf, 2), f32(buf, 3)];
        const corners = [apply(page.toDisplay, l, t), apply(page.toDisplay, r, b)];
        const cb: Box = [
          Math.min(corners[0][0], corners[1][0]),
          Math.min(corners[0][1], corners[1][1]),
          Math.max(corners[0][0], corners[1][0]),
          Math.max(corners[0][1], corners[1][1]),
        ];
        p.FPDFText_GetFillColor(text, i, buf + 16, buf + 20, buf + 24, buf + 28);
        const obj = p.FPDFText_GetTextObject(text, i);
        const k = `${obj}|${p.FPDFText_GetFontSize(text, i)}|${view().getUint32(buf + 16, true)},${view().getUint32(buf + 20, true)},${view().getUint32(buf + 24, true)}`;
        if (k !== key) {
          end();
          key = k;
        }
        box = box ? [Math.min(box[0], cb[0]), Math.min(box[1], cb[1]), Math.max(box[2], cb[2]), Math.max(box[3], cb[3])] : cb;
        if (String.fromCodePoint(cp).trim()) ink = true;
      }
      end();
    });
  } finally {
    p.FPDFText_ClosePage(text);
  }
  return spans;
}

export type Font = { handle: number };

/** Embeds a TrueType font as a CID font (Unicode text, ToUnicode for extraction). */
export function loadFont(doc: Doc, ttf: Uint8Array): Font {
  const p = pdfium();
  return withScratch(ttf.length, (ptr) => {
    heap().set(ttf, ptr);
    const handle = p.FPDFText_LoadFont(doc.handle, ptr, ttf.length, 2 /* FPDF_FONT_TRUETYPE */, true);
    if (!handle) throw new Error("cannot load stamp font");
    return { handle };
  });
}

export const closeFont = (font: Font) => pdfium().FPDFFont_Close(font.handle);

/** Adds one line of text with its baseline at display point (x, y), upright in the displayed page. */
export function addText(doc: Doc, page: Page, font: Font, size: number, rgb: [number, number, number], x: number, y: number, line: string) {
  const p = pdfium();
  const obj = p.FPDFPageObj_CreateTextObj(doc.handle, font.handle, size);
  if (!obj) throw new Error("cannot create text object");
  const units = [...line].flatMap((ch) => {
    const cp = ch.codePointAt(0)!;
    return cp > 0xffff ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)] : [cp];
  });
  withScratch(2 * (units.length + 1), (ptr) => {
    units.forEach((u, i) => view().setUint16(ptr + 2 * i, u, true));
    if (!p.FPDFText_SetText(obj, ptr)) throw new Error("cannot set stamp text");
  });
  p.FPDFPageObj_SetFillColor(obj, rgb[0], rgb[1], rgb[2], 255);
  // Glyph space is y-up; display is y-down: flip, place, then map back to PDF user space.
  const m = mul([1, 0, 0, -1, x, y], invert(page.toDisplay));
  withScratch(24, (ptr) => {
    m.forEach((v, i) => view().setFloat32(ptr + 4 * i, v, true));
    p.FPDFPageObj_SetMatrix(obj, ptr);
  });
  p.FPDFPage_InsertObject(page.handle, obj);
}

export function commitPage(page: Page) {
  if (!pdfium().FPDFPage_GenerateContent(page.handle)) throw new Error("cannot write page content");
}

/** Page text with display-space boxes of each char (tests and diagnostics). */
export function pageChars(page: Page): { text: string; boxes: Box[] } {
  const p = pdfium();
  const tp = p.FPDFText_LoadPage(page.handle);
  if (!tp) return { text: "", boxes: [] };
  try {
    const n = p.FPDFText_CountChars(tp);
    let text = "";
    const boxes: Box[] = [];
    withScratch(32, (buf) => {
      for (let i = 0; i < n; i++) {
        text += String.fromCodePoint(p.FPDFText_GetUnicode(tp, i));
        p.FPDFText_GetLooseCharBox(tp, i, buf);
        const a = apply(page.toDisplay, f32(buf, 0), f32(buf, 1));
        const b = apply(page.toDisplay, f32(buf, 2), f32(buf, 3));
        boxes.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
      }
    });
    return { text, boxes };
  } finally {
    p.FPDFText_ClosePage(tp);
  }
}
