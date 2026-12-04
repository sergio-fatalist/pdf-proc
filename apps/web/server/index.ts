import { join, normalize, resolve } from "node:path";
import { isPdfHeader, type ErrorCode, type ErrorParams } from "@pdf-proc/core/types";
import { config } from "./config.ts";
import type { Job, JobResult } from "./worker.ts";

// Container health probe: the distroless image has no curl.
if (process.argv.includes("--healthcheck")) {
  const res = await fetch(`http://127.0.0.1:${config.port}/health`).catch(() => null);
  process.exit(res?.ok ? 0 : 1);
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; worker-src 'self' blob:; " +
    "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};

const STATUS: Partial<Record<ErrorCode, number>> = {
  TOO_LARGE: 413,
  TOO_MANY_PAGES: 413,
  TIMEOUT: 408,
  BUSY: 503,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

function apiError(code: ErrorCode, params: ErrorParams = {}, headers: Record<string, string> = {}): Response {
  return Response.json({ error: { code, params } }, { status: STATUS[code] ?? 422, headers: { "Cache-Control": "no-store", ...headers } });
}

// --- static files: embedded by scripts/compile.ts in standalone binaries, from disk otherwise ---
const embedded = new Map(Object.entries((globalThis as { __PDFPROC_ASSETS__?: Record<string, string> }).__PDFPROC_ASSETS__ ?? {}));
const staticDir = resolve(config.staticDir ?? join(import.meta.dir, "..", "dist"));

async function serveStatic(pathname: string): Promise<Response> {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, "") || "index.html";
  if (rel.startsWith("..")) return new Response("Not found", { status: 404 });
  const embeddedPath = embedded.get(rel.replaceAll("\\", "/"));
  let file: Blob | null = embeddedPath ? Bun.file(embeddedPath) : null;
  if (!file && !embedded.size) {
    const f = Bun.file(join(staticDir, rel));
    if (await f.exists()) file = f;
  }
  if (!file) return pathname.includes(".") ? new Response("Not found", { status: 404 }) : serveStatic("/index.html");
  const cache = rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
  return new Response(file, { headers: { "Cache-Control": cache, "Content-Type": file.type || "application/octet-stream" } });
}

// --- per-IP sliding window rate limit for /api/* (single instance) ---
const MAX_TRACKED_CLIENTS = 10_000;
const hits = new Map<string, number[]>();

function rateLimited(ip: string, now: number): boolean {
  for (const [key, events] of hits) {
    if (!events.length || now - events[events.length - 1] >= config.rateLimitWindowMs) hits.delete(key);
  }
  while (hits.size > MAX_TRACKED_CLIENTS) hits.delete(hits.keys().next().value!);
  const events = hits.get(ip) ?? [];
  while (events.length && now - events[0] >= config.rateLimitWindowMs) events.shift();
  if (events.length >= config.rateLimitRequests) return true;
  events.push(now);
  hits.set(ip, events);
  return false;
}

// --- isolated processing: one worker per job, killed on timeout ---
let running = 0;

function runJob(job: Job): Promise<JobResult | "timeout"> {
  const worker = new Worker(new URL("./worker.ts", import.meta.url).href);
  return new Promise<JobResult | "timeout">((done) => {
    const timer = setTimeout(() => done("timeout"), config.timeoutSeconds * 1000);
    worker.onmessage = (e: MessageEvent<JobResult>) => {
      clearTimeout(timer);
      done(e.data);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      done({ ok: false, error: { code: "INTERNAL", params: {} }, detail: e.message });
    };
    worker.postMessage(job, [job.pdf.buffer as ArrayBuffer]);
  }).finally(() => worker.terminate());
}

async function stamp(req: Request): Promise<Response> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > config.maxUploadBytes + 1024 * 1024) return apiError("TOO_LARGE", { mb: config.maxUploadBytes / 1024 / 1024 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("NOT_PDF");
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return apiError("NOT_PDF");
  if (file.size > config.maxUploadBytes) return apiError("TOO_LARGE", { mb: config.maxUploadBytes / 1024 / 1024 });
  const pdf = new Uint8Array(await file.arrayBuffer());
  if (!isPdfHeader(pdf)) return apiError("NOT_PDF");
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  if (running >= config.maxConcurrent) return apiError("BUSY");
  running++;
  let result: JobResult | "timeout";
  try {
    result = await runJob({ pdf, lines: [1, 2, 3, 4].map((i) => text(`line${i}`)), pages: text("pages"), maxPages: config.maxPages });
  } finally {
    running--;
  }
  if (result === "timeout") return apiError("TIMEOUT");
  if (!result.ok) {
    if (result.error.code === "INTERNAL") console.error("PDF processing failed:", result.detail);
    return apiError(result.error.code, result.error.params);
  }
  const out = new FormData();
  out.append("report", JSON.stringify(result.report));
  out.append("pdf", new Blob([result.pdf as BlobPart], { type: "application/pdf" }), "stamped.pdf");
  return new Response(out, { headers: { "Cache-Control": "no-store" } });
}

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  maxRequestBodySize: config.maxUploadBytes + 1024 * 1024,
  async fetch(req, srv) {
    const url = new URL(req.url);
    let res: Response;
    if (url.pathname === "/health") {
      res = Response.json({ status: "ok" });
    } else if (url.pathname.startsWith("/api/")) {
      const forwarded = config.trustProxy ? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() : undefined;
      const ip = forwarded || srv.requestIP(req)?.address || "unknown";
      if (rateLimited(ip, performance.now())) {
        res = apiError("RATE_LIMITED", {}, { "Retry-After": String(config.rateLimitWindowMs / 1000) });
      } else if (url.pathname === "/api/limits" && req.method === "GET") {
        res = Response.json(
          { maxUploadBytes: config.maxUploadBytes, maxPages: config.maxPages, timeoutSeconds: config.timeoutSeconds },
          { headers: { "Cache-Control": "no-store" } },
        );
      } else if (url.pathname === "/api/stamp" && req.method === "POST") {
        res = await stamp(req);
      } else {
        res = new Response("Not found", { status: 404 });
      }
    } else if (req.method === "GET" || req.method === "HEAD") {
      res = await serveStatic(url.pathname);
    } else {
      res = new Response("Method not allowed", { status: 405 });
    }
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    return res;
  },
  error(err) {
    console.error(err);
    return apiError("INTERNAL");
  },
});

console.log(`pdf-proc web listening on http://${server.hostname}:${server.port}`);
