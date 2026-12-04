import { readFileSync } from "node:fs";
import wasmPath from "../../../../packages/core/node_modules/mupdf/dist/mupdf-wasm.wasm?asset&asarUnpack";

export type Job = { pdf: Uint8Array; lines: string[]; pages: string };

(globalThis as Record<string, unknown>).$libmupdf_wasm_Module = { wasmBinary: readFileSync(wasmPath) };

// Listener is installed synchronously; mupdf's top-level await would otherwise delay it past the first message.
process.parentPort.once("message", async ({ data }: { data: Job }) => {
  const { countPages, parsePages, stampPdf, toErrorPayload, validateStampLines } = await import("@pdf-proc/core");
  try {
    validateStampLines(data.lines);
    const pageCount = countPages(data.pdf);
    const result = stampPdf(data.pdf, data.lines, { pages: parsePages(data.pages, pageCount) });
    process.parentPort.postMessage({ ok: true, pdf: result.pdf, report: result.report });
  } catch (e) {
    process.parentPort.postMessage({ ok: false, error: toErrorPayload(e), detail: e instanceof Error ? e.message : String(e) });
  }
});
