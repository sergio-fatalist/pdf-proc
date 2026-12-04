import { readFileSync } from "node:fs";
import wasmPath from "@embedpdf/pdfium/pdfium.wasm" with { type: "file" };
import { countPages, initEngine, parsePages, stampPdf, toErrorPayload, validateStampLines } from "@pdf-proc/core";

declare const self: Worker;

export type Job = { pdf: Uint8Array; lines: string[]; pages: string; maxPages: number };
export type JobResult =
  | { ok: true; pdf: Uint8Array; report: unknown }
  | { ok: false; error: ReturnType<typeof toErrorPayload>; detail?: string };

// The import attribute embeds the wasm into `bun build --compile` binaries.
const ready = initEngine(readFileSync(wasmPath as unknown as string));

self.onmessage = async (event: MessageEvent<Job>) => {
  const { pdf, lines, pages, maxPages } = event.data;
  let msg: JobResult;
  try {
    await ready;
    validateStampLines(lines);
    const pageCount = countPages(pdf);
    const result = stampPdf(pdf, lines, { pages: parsePages(pages, pageCount), maxPages });
    msg = { ok: true, pdf: result.pdf, report: result.report };
  } catch (e) {
    msg = { ok: false, error: toErrorPayload(e), detail: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(msg, msg.ok ? [msg.pdf.buffer as ArrayBuffer] : []);
};
