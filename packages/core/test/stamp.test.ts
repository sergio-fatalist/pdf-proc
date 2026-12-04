import { describe, expect, test } from "bun:test";
import * as mupdf from "mupdf";
import { parsePages, stampPdf, StampError, validateStampLines } from "../src/index.ts";

const fixtures = new URL("./fixtures/", import.meta.url);
const load = async (name: string) => new Uint8Array(await Bun.file(new URL(name, fixtures)).arrayBuffer());
// Placements produced by the original Python implementation (pdf-stamping db686d7, PyMuPDF 1.28.2).
const reference: { lines: string[]; files: Record<string, { page: number; status: string; x_pt: number | ""; y_pt: number | "" }[]> } =
  await Bun.file(new URL("reference.json", fixtures)).json();
const DATE_ONLY = ["", "", "", "11/10/2026"];

function makePdf(pages: number, text = (i: number) => `Page marker ${i + 1}`): Uint8Array {
  const doc = new mupdf.PDFDocument();
  const font = doc.addSimpleFont(new mupdf.Font("Helvetica"));
  for (let i = 0; i < pages; i++) {
    const res = doc.addObject({ Font: { F1: font } });
    const content = `BT /F1 12 Tf 72 720 Td (${text(i)}) Tj ET`;
    doc.insertPage(-1, doc.addPage([0, 0, 612, 792], 0, res, content));
  }
  const buf = doc.saveToBuffer("");
  return buf.asUint8Array().slice();
}

function pageWords(pdf: Uint8Array, index: number) {
  const doc = mupdf.Document.openDocument(pdf, "application/pdf");
  const json = JSON.parse(doc.loadPage(index).toStructuredText("").asJSON());
  return json.blocks.flatMap((b: any) => b.lines ?? []).map((l: any) => ({ text: l.text as string, ...l.bbox }));
}

const pageText = (pdf: Uint8Array, index: number) => pageWords(pdf, index).map((w: { text: string }) => w.text).join("\n");

describe("placement parity with the Python original", () => {
  for (const [name, rows] of Object.entries(reference.files)) {
    test(name, async () => {
      const { report } = stampPdf(await load(name), reference.lines);
      expect(report.map((r) => r.status)).toEqual(rows.map((r) => r.status as any));
      rows.forEach((r, i) => {
        if (r.status !== "STAMPED") return;
        expect(report[i].rect!.x).toBeCloseTo(r.x_pt as number, 2);
        expect(report[i].rect!.y).toBeCloseTo(r.y_pt as number, 2);
      });
    });
  }
});

describe("stamp text", () => {
  test("lands inside the reported rect, upright, also on rotated pages", async () => {
    for (const name of ["text.pdf", "rotated90.pdf", "rotated270.pdf", "offset_mediabox.pdf"]) {
      const { pdf, report } = stampPdf(await load(name), reference.lines);
      const r = report[0].rect!;
      const w = pageWords(pdf, 0).find((l: { text: string }) => l.text === "Approved");
      expect(w).toBeDefined();
      expect(w.x).toBeGreaterThanOrEqual(r.x);
      expect(w.y).toBeGreaterThanOrEqual(r.y);
      expect(w.x + w.w).toBeLessThanOrEqual(r.x + r.width);
      expect(w.y + w.h).toBeLessThanOrEqual(r.y + r.height);
      expect(w.w).toBeGreaterThan(w.h);
    }
  });

  test("Cyrillic and accented Latin are embedded and extractable", () => {
    const lines = ["\u041f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043e", "Citt\u00e0", "", "01.01.2026"];
    const { pdf, report } = stampPdf(makePdf(1), lines);
    expect(report[0].status).toBe("STAMPED");
    const text = pageText(pdf, 0);
    expect(text).toContain(lines[0]);
    expect(text).toContain(lines[1]);
  });
});

describe("validation (ported from tests/test_pdf_stamping.py)", () => {
  test("blank default lines are allowed but at least one line is required", () => {
    validateStampLines(DATE_ONLY);
    expect(() => validateStampLines(["", "", "", ""])).toThrow(StampError);
  });

  test("wrong number of lines rejected", () => {
    expect(() => validateStampLines(["one", "two"])).toThrow(StampError);
  });

  test("too long line rejected with its number", () => {
    try {
      validateStampLines(["", "W".repeat(40), "", ""]);
      throw new Error("expected failure");
    } catch (e) {
      expect((e as StampError).code).toBe("LINE_TOO_LONG");
      expect((e as StampError).params.line).toBe(2);
    }
  });

  test("characters missing from the font are rejected", () => {
    expect(() => validateStampLines(["\u6f22\u5b57", "", "", ""])).toThrow(StampError);
  });

  test("stampPdf returns a PDF and a page result", () => {
    const { pdf, report } = stampPdf(makePdf(1), DATE_ONLY);
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe("%PDF-");
    expect(report).toHaveLength(1);
    expect(report[0].page).toBe(1);
    expect(["STAMPED", "NO_SAFE_SPACE", "NEEDS_REVIEW"]).toContain(report[0].status);
  });

  test("no page selection processes every page", () => {
    const { report } = stampPdf(makePdf(4), DATE_ONLY);
    expect(report.map((r) => r.page)).toEqual([1, 2, 3, 4]);
  });

  test("only selected pages are reported and changed", () => {
    const source = makePdf(4);
    const { pdf, report } = stampPdf(source, DATE_ONLY, { pages: [2, 4] });
    expect(report.map((r) => r.page)).toEqual([2, 4]);
    for (const i of [0, 2]) expect(pageText(pdf, i)).toBe(pageText(source, i));
    expect(pageText(pdf, 1)).toContain("Page marker 2");
    expect(pageText(pdf, 1)).toContain("11/10/2026");
    expect(pageText(pdf, 3)).toContain("Page marker 4");
  });

  test("invalid page selection is rejected", () => {
    const pdf = makePdf(4);
    for (const pages of [[0], [5], [], [1, 1], [1.5]]) {
      expect(() => stampPdf(pdf, DATE_ONLY, { pages })).toThrow(StampError);
    }
  });

  test("non-PDF input and page limit", () => {
    expect(() => stampPdf(new TextEncoder().encode("hello"), DATE_ONLY)).toThrow(StampError);
    expect(() => stampPdf(makePdf(3), DATE_ONLY, { maxPages: 2 })).toThrow(StampError);
  });
});

describe("parsePages", () => {
  test("ranges and lists", () => {
    expect(parsePages("", 10)).toBeNull();
    expect(parsePages("1-3, 5,8 - 9", 10)).toEqual([1, 2, 3, 5, 8, 9]);
    expect(parsePages("3,1,3", 10)).toEqual([1, 3]);
  });
  test("errors", () => {
    for (const s of ["0", "11", "3-1", "a", "1,,2", "1-"]) expect(() => parsePages(s, 10)).toThrow(StampError);
  });
});
