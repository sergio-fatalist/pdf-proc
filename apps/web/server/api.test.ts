import { afterAll, beforeAll, expect, test } from "bun:test";

const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
const fixture = (name: string) => Bun.file(new URL(`../../../packages/core/test/fixtures/${name}`, import.meta.url));
let server: Bun.Subprocess;

beforeAll(async () => {
  server = Bun.spawn(["bun", new URL("./index.ts", import.meta.url).pathname], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), PDF_RATE_LIMIT_REQUESTS: "1000", PDF_MAX_PAGES: "2" },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) return;
    await Bun.sleep(100);
  }
  throw new Error("server did not start");
});

afterAll(() => server.kill());

function form(file: Blob, fields: Record<string, string>) {
  const f = new FormData();
  f.append("file", file, "doc.pdf");
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

test("limits", async () => {
  const res = await fetch(`${base}/api/limits`);
  expect(await res.json()).toEqual({ maxUploadBytes: 50 * 1024 * 1024, maxPages: 2, timeoutSeconds: 60 });
});

test("stamps selected pages and returns PDF plus report", async () => {
  const res = await fetch(`${base}/api/stamp`, {
    method: "POST",
    body: form(fixture("rotated90.pdf"), { line1: "ACME", line4: "01.01.2026", pages: "1" }),
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
  const parts = await res.formData();
  const pdf = parts.get("pdf") as Blob;
  expect(new TextDecoder().decode((await pdf.bytes()).subarray(0, 5))).toBe("%PDF-");
  expect(JSON.parse(parts.get("report") as string)).toEqual([
    { page: 1, status: "STAMPED", stage: "EMPTY", rect: { x: 688.47, y: 523.02, width: 130, height: 47 } },
  ]);
});

test("errors carry codes", async () => {
  const post = async (file: Blob, fields: Record<string, string>) => {
    const res = await fetch(`${base}/api/stamp`, { method: "POST", body: form(file, fields) });
    return [res.status, ((await res.json()) as { error: { code: string } }).error.code];
  };
  expect(await post(new Blob(["hello"]), { line1: "x" })).toEqual([422, "NOT_PDF"]);
  expect(await post(fixture("text.pdf"), {})).toEqual([422, "EMPTY_STAMP"]);
  expect(await post(fixture("text.pdf"), { line1: "x", pages: "5" })).toEqual([422, "PAGES_OUT_OF_RANGE"]);
  expect(await post(fixture("boxes_multipage.pdf"), { line1: "x" })).toEqual([413, "TOO_MANY_PAGES"]);
});

test("path traversal is rejected", async () => {
  expect((await fetch(`${base}/..%2f..%2fpackage.json`)).status).toBe(404);
});

test.skipIf(!(await Bun.file(new URL("../dist/index.html", import.meta.url)).exists()))("serves the built client", async () => {
  expect((await fetch(`${base}/`)).headers.get("content-type")).toContain("text/html");
  expect((await fetch(`${base}/some/client/route`)).headers.get("content-type")).toContain("text/html");
});
