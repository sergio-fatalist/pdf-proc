import "./mupdf-wasm.ts";
import type { toErrorPayload } from "@pdf-proc/core";

declare const self: Worker;

export type Job = { pdf: Uint8Array; lines: string[]; pages: string; maxPages: number };
export type JobResult =
  | { ok: true; pdf: Uint8Array; report: unknown }
  | { ok: false; error: ReturnType<typeof toErrorPayload>; detail?: string };

// Handler is installed synchronously; mupdf uses top-level await and Bun drops messages that arrive during it.
self.onmessage = async (event: MessageEvent<Job>) => {
  const { countPages, parsePages, stampPdf, toErrorPayload, validateStampLines } = await import("@pdf-proc/core");
  const { pdf, lines, pages, maxPages } = event.data;
  let msg: JobResult;
  try {
    validateStampLines(lines);
    const pageCount = countPages(pdf);
    const result = stampPdf(pdf, lines, { pages: parsePages(pages, pageCount), maxPages });
    msg = { ok: true, pdf: result.pdf, report: result.report };
  } catch (e) {
    msg = { ok: false, error: toErrorPayload(e), detail: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(msg, msg.ok ? [msg.pdf.buffer as ArrayBuffer] : []);
};
