import { readFileSync } from "node:fs";
import wasmPath from "@embedpdf/pdfium/pdfium.wasm?asset&asarUnpack";
import { countPages, initEngine, parsePages, stampPdf, toErrorPayload, validateStampLines } from "@pdf-proc/core";

export type Job = { pdf: Uint8Array; lines: string[]; pages: string };

const ready = initEngine(readFileSync(wasmPath));

process.parentPort.once("message", async ({ data }: { data: Job }) => {
  try {
    await ready;
    validateStampLines(data.lines);
    const pageCount = countPages(data.pdf);
    const result = stampPdf(data.pdf, data.lines, { pages: parsePages(data.pages, pageCount) });
    process.parentPort.postMessage({ ok: true, pdf: result.pdf, report: result.report });
  } catch (e) {
    process.parentPort.postMessage({ ok: false, error: toErrorPayload(e), detail: e instanceof Error ? e.message : String(e) });
  }
});
