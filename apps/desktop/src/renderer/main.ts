import { BackendError, mountApp, type Backend } from "@pdf-proc/ui";
import type { ErrorCode, ErrorParams, PageReport } from "@pdf-proc/core/types";

type Reply = { ok: true; pdf: Uint8Array; report: PageReport[] } | { ok: false; error: { code: ErrorCode; params: ErrorParams } };

declare global {
  interface Window {
    pdfProc: { stamp(job: { pdf: Uint8Array; lines: string[]; pages: string }): Promise<Reply> };
  }
}

const backend: Backend = {
  mode: "desktop",
  limits: async () => ({ maxUploadBytes: null, maxPages: null, timeoutSeconds: null }),
  async stamp({ pdf, lines, pages }) {
    const reply = await window.pdfProc.stamp({ pdf, lines, pages });
    if (!reply.ok) throw new BackendError(reply.error.code, reply.error.params);
    return { pdf: reply.pdf, report: reply.report };
  },
};

mountApp(document.getElementById("app")!, backend);
