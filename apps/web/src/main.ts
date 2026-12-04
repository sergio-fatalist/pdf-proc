import { BackendError, mountApp, type Backend } from "@pdf-proc/ui";
import type { Limits, PageReport } from "@pdf-proc/core/types";

async function fail(res: Response): Promise<never> {
  let body: { error?: { code?: string; params?: Record<string, string | number> } } = {};
  try {
    body = await res.json();
  } catch {
    // non-JSON error (proxy, network)
  }
  const code = body.error?.code ?? (res.status === 429 ? "RATE_LIMITED" : res.status === 413 ? "TOO_LARGE" : "INTERNAL");
  throw new BackendError(code as BackendError["code"], body.error?.params);
}

const backend: Backend = {
  mode: "web",
  async limits() {
    const res = await fetch("/api/limits");
    if (!res.ok) return fail(res);
    return (await res.json()) as Limits;
  },
  async stamp({ pdf, lines, pages }) {
    const form = new FormData();
    form.append("file", new Blob([pdf as BlobPart], { type: "application/pdf" }), "document.pdf");
    lines.forEach((line, i) => form.append(`line${i + 1}`, line));
    form.append("pages", pages);
    const res = await fetch("/api/stamp", { method: "POST", body: form });
    if (!res.ok) return fail(res);
    // Multipart response: binary PDF plus JSON report without base64 overhead.
    const parts = await res.formData();
    const file = parts.get("pdf");
    const report = parts.get("report");
    if (!(file instanceof Blob) || typeof report !== "string") throw new BackendError("INTERNAL");
    return { pdf: new Uint8Array(await file.arrayBuffer()), report: JSON.parse(report) as PageReport[] };
  },
};

mountApp(document.getElementById("app")!, backend);
