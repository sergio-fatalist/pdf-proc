import * as mupdf from "mupdf";
import { findFreeSpace, STAMP_HEIGHT_PT, STAMP_WIDTH_PT } from "./placement.ts";
import { isPdfHeader, StampError, type PageReport, type StampResult } from "./types.ts";

const FONT_SIZE_PT = 8.5;
const LINE_SPACING_PT = 10.5;
const TEXT_LEFT_PADDING_PT = 4.5;
const TEXT_TOP_PADDING_PT = 3.5;
const STAMP_COLOR = "0.88 0 0";
const FONT_RESOURCE = "PdfProcStamp";

// Built-in Nimbus Sans Bold: Helvetica-Bold metrics plus Cyrillic and Greek.
let font: mupdf.Font | null = null;
const stampFont = () => (font ??= new mupdf.Font("Helvetica-Bold"));

function glyphs(line: string): number[] {
  return [...line].map((ch) => stampFont().encodeCharacter(ch.codePointAt(0)!));
}

export function validateStampLines(lines: readonly string[]): void {
  if (lines.length !== 4) throw new StampError("EMPTY_STAMP");
  const available = STAMP_WIDTH_PT - 2 * TEXT_LEFT_PADDING_PT;
  let nonEmpty = 0;
  lines.forEach((raw, index) => {
    const line = String(raw).trim();
    if (!line) return;
    nonEmpty++;
    const gids = glyphs(line);
    const missing = [...line].filter((ch, i) => gids[i] === 0 && ch.trim());
    if (missing.length) throw new StampError("UNSUPPORTED_CHARS", { line: index + 1, chars: [...new Set(missing)].join("") });
    const width = gids.reduce((sum, g) => sum + stampFont().advanceGlyph(g), 0) * FONT_SIZE_PT;
    if (width > available) {
      throw new StampError("LINE_TOO_LONG", { line: index + 1, width: Number(width.toFixed(1)), max: available });
    }
  });
  if (!nonEmpty) throw new StampError("EMPTY_STAMP");
}

const num = (v: number) => Number(v.toFixed(4)).toString();

function addStampToPage(doc: mupdf.PDFDocument, page: mupdf.PDFPage, fontRef: mupdf.PDFObject, x0: number, y0: number, lines: readonly string[]) {
  const pageObj = page.getObject();
  let resources = pageObj.get("Resources");
  if (resources.isNull()) {
    // Inherited resources: give the page its own shallow copy.
    const inherited = pageObj.getInheritable("Resources");
    resources = doc.newDictionary();
    if (!inherited.isNull()) inherited.forEach((v, k) => resources.put(k, v));
    pageObj.put("Resources", resources);
  }
  let fonts = resources.get("Font");
  if (fonts.isNull()) {
    fonts = doc.newDictionary();
    resources.put("Font", fonts);
  }
  fonts.put(FONT_RESOURCE, fontRef);

  // Draw in display space (y down, rotation applied) and map back to PDF user space.
  const inv = mupdf.Matrix.invert(page.getTransform());
  const ops = ["Q", "q", `${inv.map(num).join(" ")} cm`, "BT", `/${FONT_RESOURCE} ${FONT_SIZE_PT} Tf`, `${STAMP_COLOR} rg`];
  const firstBaseline = y0 + TEXT_TOP_PADDING_PT + FONT_SIZE_PT;
  lines.forEach((raw, index) => {
    const line = String(raw).trim();
    if (!line) return;
    const hex = glyphs(line).map((g) => g.toString(16).padStart(4, "0")).join("");
    ops.push(`1 0 0 -1 ${num(x0 + TEXT_LEFT_PADDING_PT)} ${num(firstBaseline + index * LINE_SPACING_PT)} Tm <${hex}> Tj`);
  });
  ops.push("ET", "Q", "");

  // Wrap the original content in q/Q so a leftover CTM cannot move the stamp.
  const before = doc.addStream("q\n", {});
  const after = doc.addStream(ops.join("\n"), {});
  const contents = doc.newArray();
  contents.push(before);
  const old = pageObj.get("Contents");
  if (old.isArray()) old.forEach((v) => contents.push(v));
  else if (!old.isNull()) contents.push(old);
  contents.push(after);
  pageObj.put("Contents", contents);
}

export type StampOptions = { pages?: number[] | null; maxPages?: number | null };

/** Stamps the given 1-based pages (all when pages is null); unselected pages are left untouched. */
export function stampPdf(input: Uint8Array, lines: readonly string[], opts: StampOptions = {}): StampResult {
  validateStampLines(lines);
  if (!isPdfHeader(input)) throw new StampError("NOT_PDF");

  let doc: mupdf.Document;
  try {
    doc = mupdf.Document.openDocument(input, "application/pdf");
  } catch {
    throw new StampError("NOT_PDF");
  }
  try {
    const pdf = doc.asPDF();
    if (!pdf) throw new StampError("NOT_PDF");
    if (doc.needsPassword()) throw new StampError("ENCRYPTED");
    const pageCount = doc.countPages();
    if (pageCount === 0) throw new StampError("NO_PAGES");
    if (opts.maxPages && pageCount > opts.maxPages) throw new StampError("TOO_MANY_PAGES", { max: opts.maxPages });

    const selected = opts.pages ?? Array.from({ length: pageCount }, (_, i) => i + 1);
    if (!selected.length) throw new StampError("BAD_PAGES");
    if (new Set(selected).size !== selected.length || selected.some((p) => !Number.isInteger(p))) {
      throw new StampError("BAD_PAGES");
    }
    if (selected.some((p) => p < 1 || p > pageCount)) throw new StampError("PAGES_OUT_OF_RANGE", { max: pageCount });

    let fontRef: mupdf.PDFObject | null = null;
    const report: PageReport[] = [];
    for (const pageNo of [...selected].sort((a, b) => a - b)) {
      const page = pdf.loadPage(pageNo - 1) as mupdf.PDFPage;
      try {
        let place;
        try {
          place = findFreeSpace(page);
        } catch (e) {
          report.push({ page: pageNo, status: "NEEDS_REVIEW", error: `analysis: ${errText(e)}` });
          continue;
        }
        if (!place) {
          report.push({ page: pageNo, status: "NO_SAFE_SPACE" });
          continue;
        }
        try {
          fontRef ??= pdf.addFont(stampFont());
          addStampToPage(pdf, page, fontRef, place.x0, place.y0, lines);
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
        page.destroy();
      }
    }
    if (fontRef) pdf.subsetFonts();
    const buf = pdf.saveToBuffer("garbage=1,compress");
    const out = buf.asUint8Array().slice();
    buf.destroy();
    return { pdf: out, report };
  } finally {
    doc.destroy();
  }
}

/** Opens the document only to count pages (for request validation before heavy work). */
export function countPages(input: Uint8Array): number {
  if (!isPdfHeader(input)) throw new StampError("NOT_PDF");
  let doc: mupdf.Document;
  try {
    doc = mupdf.Document.openDocument(input, "application/pdf");
  } catch {
    throw new StampError("NOT_PDF");
  }
  try {
    if (doc.needsPassword()) throw new StampError("ENCRYPTED");
    const n = doc.countPages();
    if (n === 0) throw new StampError("NO_PAGES");
    return n;
  } finally {
    doc.destroy();
  }
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 300);
