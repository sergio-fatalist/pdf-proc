const int = (name: string, fallback: number) => {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// Env names kept from pdf-stamping so existing deployments keep working.
export const config = {
  host: process.env.HOST ?? "0.0.0.0",
  port: int("PORT", 8080),
  maxUploadBytes: int("PDF_MAX_UPLOAD_MB", 50) * 1024 * 1024,
  maxPages: int("PDF_MAX_PAGES", 200),
  timeoutSeconds: int("PDF_TASK_TIMEOUT", 60),
  maxConcurrent: int("PDF_MAX_CONCURRENT", 2),
  rateLimitRequests: int("PDF_RATE_LIMIT_REQUESTS", 30),
  rateLimitWindowMs: int("PDF_RATE_LIMIT_WINDOW_SECONDS", 60) * 1000,
  // Set when running behind a reverse proxy that overwrites X-Forwarded-For.
  trustProxy: process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true",
  staticDir: process.env.STATIC_DIR,
};
