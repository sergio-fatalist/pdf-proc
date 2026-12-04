import { beforeAll, describe, expect, test } from "bun:test";
import * as engine from "../src/engine.ts";
import { initEngine, parsePages, stampPdf, StampError, validateStampLines } from "../src/index.ts";

const fixtures = new URL("./fixtures/", import.meta.url);
const load = async (name: string) => new Uint8Array(await Bun.file(new URL(name, fixtures)).arrayBuffer());
// Placements produced by the original Python implementation (pdf-stamping db686d7, PyMuPDF 1.28.2).
const reference: { lines: string[]; files: Record<string, { page: number; status: string; x_pt: number | ""; y_pt: number | "" }[]> } =
  await Bun.file(new URL("reference.json", fixtures)).json();
// PDFium antialiasing differs slightly from MuPDF; where it changes a tie-break we record our result.
const KNOWN_DIFFERENCES: Record<string, { x: number; y: number }> = {
  "boxes_multipage.pdf": { x: 422.26, y: 760.44 }, // one 7.2 pt grid step lower than the original
};
const DATE_ONLY = ["", "", "", "11/10/2026"];

beforeAll(async () => {
  await initEngine(await Bun.file(Bun.resolveSync("@embedpdf/pdfium/pdfium.wasm", import.meta.dir)).bytes());
});

/** Minimal PDF with one Helvetica text line per page. */
function makePdf(pages: number, text = (i: number) => `Page marker ${i + 1}`): Uint8Array {
  const objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: string[] = [];
  for (let i = 0; i < pages; i++) {
    const content = `BT /F1 12 Tf 72 720 Td (${text(i)}) Tj ET`;
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objs.length} 0 R >>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.7\n";
  const offsets = objs.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

function withPage<T>(pdf: Uint8Array, index: number, fn: (page: engine.Page) => T): T {
  const doc = engine.openDocument(pdf);
  const page = engine.loadPage(doc, index);
  try {
    return fn(page);
  } finally {
    engine.closePage(page);
    engine.closeDocument(doc);
  }
}

const pageText = (pdf: Uint8Array, index: number) => withPage(pdf, index, (p) => engine.pageChars(p).text);

function textBox(pdf: Uint8Array, index: number, needle: string): engine.Box | null {
  return withPage(pdf, index, (p) => {
    const { text, boxes } = engine.pageChars(p);
    const at = text.indexOf(needle);
    if (at < 0) return null;
    const b = boxes.slice(at, at + needle.length);
    return [Math.min(...b.map((v) => v[0])), Math.min(...b.map((v) => v[1])), Math.max(...b.map((v) => v[2])), Math.max(...b.map((v) => v[3]))];
  });
}

describe("placement matches the Python original", () => {
  for (const [name, rows] of Object.entries(reference.files)) {
    test(name, async () => {
      const { report } = stampPdf(await load(name), reference.lines);
      expect(report.map((r) => r.status)).toEqual(rows.map((r) => r.status as any));
      rows.forEach((r, i) => {
        if (r.status !== "STAMPED") return;
        const want = KNOWN_DIFFERENCES[name] ?? { x: r.x_pt as number, y: r.y_pt as number };
        expect(report[i].rect!.x).toBeCloseTo(want.x, 2);
        expect(report[i].rect!.y).toBeCloseTo(want.y, 2);
      });
    });
  }
});

describe("stamped output", () => {
  test("page content outside the stamp is pixel-identical", async () => {
    for (const name of ["scan.pdf", "dense_2250_spans.pdf", "boxes_multipage.pdf", "rotated270.pdf", "offset_mediabox.pdf"]) {
      const src = await load(name);
      const { pdf, report } = stampPdf(src, reference.lines);
      const r = report[0].rect!;
      const before = withPage(src, 0, (p) => engine.renderGray(p, 1));
      const after = withPage(pdf, 0, (p) => engine.renderGray(p, 1));
      let changed = 0;
      for (let y = 0; y < before.height; y++) {
        for (let x = 0; x < before.width; x++) {
          const inStamp = x >= r.x - 1 && x <= r.x + r.width + 1 && y >= r.y - 1 && y <= r.y + r.height + 1;
          if (!inStamp && before.data[y * before.width + x] !== after.data[y * before.width + x]) changed++;
        }
      }
      expect({ name, changed }).toEqual({ name, changed: 0 });
    }
  });

  test("text lands inside the reported rect, upright, also on rotated pages", async () => {
    for (const name of ["text.pdf", "rotated90.pdf", "rotated270.pdf", "offset_mediabox.pdf"]) {
      const { pdf, report } = stampPdf(await load(name), reference.lines);
      const r = report[0].rect!;
      const b = textBox(pdf, 0, "Approved");
      expect(b).not.toBeNull();
      const [x0, y0, x1, y1] = b!;
      expect(x0).toBeGreaterThanOrEqual(r.x);
      expect(y0).toBeGreaterThanOrEqual(r.y);
      expect(x1).toBeLessThanOrEqual(r.x + r.width);
      expect(y1).toBeLessThanOrEqual(r.y + r.height);
      expect(x1 - x0).toBeGreaterThan(y1 - y0);
    }
  });

  test("Cyrillic, Greek and accented Latin are embedded and extractable", () => {
    const lines = ["\u041f\u0440\u043e\u0432\u0435\u0440\u0435\u043d\u043e", "Citt\u00e0 \u03b1\u03b2\u03b3", "", "01.01.2026"];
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

  test("line width uses Helvetica-Bold metrics", () => {
    // 121 pt available at 8.5 pt: "W" is 0.944 em, so 15 fit and 16 do not.
    validateStampLines(["", "W".repeat(15), "", ""]);
    try {
      validateStampLines(["", "W".repeat(16), "", ""]);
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
    expect(() => stampPdf(new TextEncoder().encode("%PDF-1.7 garbage"), DATE_ONLY)).toThrow(StampError);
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
