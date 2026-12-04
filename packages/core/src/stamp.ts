import * as engine from "./engine.ts";
import { findFreeSpace, RENDER_ZOOM, STAMP_HEIGHT_PT, STAMP_WIDTH_PT } from "./placement.ts";
import { STAMP_FONT_BASE64 } from "./stamp-font.ts";
import { readTtf, type TtfMetrics } from "./ttf.ts";
import { isPdfHeader, StampError, type PageReport, type StampResult } from "./types.ts";

const FONT_SIZE_PT = 8.5;
const LINE_SPACING_PT = 10.5;
const TEXT_LEFT_PADDING_PT = 4.5;
const TEXT_TOP_PADDING_PT = 3.5;
const STAMP_RGB: [number, number, number] = [224, 0, 0];

let fontData: Uint8Array | null = null;
let metrics: TtfMetrics | null = null;
const stampFont = () => (fontData ??= Uint8Array.from(atob(STAMP_FONT_BASE64), (c) => c.charCodeAt(0)));
const fontMetrics = () => (metrics ??= readTtf(stampFont()));

export function validateStampLines(lines: readonly string[]): void {
  if (lines.length !== 4) throw new StampError("EMPTY_STAMP");
  const available = STAMP_WIDTH_PT - 2 * TEXT_LEFT_PADDING_PT;
  const m = fontMetrics();
  let nonEmpty = 0;
  lines.forEach((raw, index) => {
    const line = String(raw).trim();
    if (!line) return;
    nonEmpty++;
    const chars = [...line];
    const gids = chars.map((ch) => m.glyphOf(ch.codePointAt(0)!));
    const missing = chars.filter((ch, i) => gids[i] === 0 && ch.trim());
    if (missing.length) throw new StampError("UNSUPPORTED_CHARS", { line: index + 1, chars: [...new Set(missing)].join("") });
    const width = gids.reduce((sum, g) => sum + m.advance(g), 0) * FONT_SIZE_PT;
    if (width > available) {
      throw new StampError("LINE_TOO_LONG", { line: index + 1, width: Number(width.toFixed(1)), max: available });
    }
  });
  if (!nonEmpty) throw new StampError("EMPTY_STAMP");
}

function open(input: Uint8Array): engine.Doc {
  if (!isPdfHeader(input)) throw new StampError("NOT_PDF");
  const doc = engine.openDocument(input);
  if (engine.pageCount(doc) === 0) {
    engine.closeDocument(doc);
    throw new StampError("NO_PAGES");
  }
  return doc;
}

/** Opens the document only to count pages (request validation before heavy work). */
export function countPages(input: Uint8Array): number {
  const doc = open(input);
  try {
    return engine.pageCount(doc);
  } finally {
    engine.closeDocument(doc);
  }
}

export type StampOptions = { pages?: number[] | null; maxPages?: number | null };

/** Stamps the given 1-based pages (all when pages is null); unselected pages are left untouched. */
export function stampPdf(input: Uint8Array, lines: readonly string[], opts: StampOptions = {}): StampResult {
  validateStampLines(lines);
  const doc = open(input);
  let font: engine.Font | null = null;
  try {
    const pageCount = engine.pageCount(doc);
    if (opts.maxPages && pageCount > opts.maxPages) throw new StampError("TOO_MANY_PAGES", { max: opts.maxPages });

    const selected = opts.pages ?? Array.from({ length: pageCount }, (_, i) => i + 1);
    if (!selected.length || new Set(selected).size !== selected.length || selected.some((p) => !Number.isInteger(p))) {
      throw new StampError("BAD_PAGES");
    }
    if (selected.some((p) => p < 1 || p > pageCount)) throw new StampError("PAGES_OUT_OF_RANGE", { max: pageCount });

    const report: PageReport[] = [];
    for (const pageNo of [...selected].sort((a, b) => a - b)) {
      const page = engine.loadPage(doc, pageNo - 1);
      try {
        let place;
        try {
          place = findFreeSpace({
            width: page.width,
            height: page.height,
            gray: engine.renderGray(page, RENDER_ZOOM),
            paths: engine.pathGeometry(page),
            spans: engine.textSpans(page),
          });
        } catch (e) {
          report.push({ page: pageNo, status: "NEEDS_REVIEW", error: `analysis: ${errText(e)}` });
          continue;
        }
        if (!place) {
          report.push({ page: pageNo, status: "NO_SAFE_SPACE" });
          continue;
        }
        try {
          font ??= engine.loadFont(doc, stampFont());
          const firstBaseline = place.y0 + TEXT_TOP_PADDING_PT + FONT_SIZE_PT;
          lines.forEach((raw, index) => {
            const line = String(raw).trim();
            if (line) engine.addText(doc, page, font!, FONT_SIZE_PT, STAMP_RGB, place.x0 + TEXT_LEFT_PADDING_PT, firstBaseline + index * LINE_SPACING_PT, line);
          });
          engine.commitPage(page);
          report.push({
            page: pageNo,
            status: "STAMPED",
            stage: place.stage,
            rect: { x: round2(place.x0), y: round2(place.y0), width: STAMP_WIDTH_PT, height: STAMP_HEIGHT_PT },
          });
        } catch (e) {
          report.push({ page: pageNo, status: "NEEDS_REVIEW", error: `insert: ${errText(e)}` });
        }
      } finally {
        engine.closePage(page);
      }
    }
    return { pdf: engine.saveDocument(doc), report };
  } finally {
    if (font) engine.closeFont(font);
    engine.closeDocument(doc);
  }
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 300);
