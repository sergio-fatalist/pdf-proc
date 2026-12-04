// Builds standalone web server executables with the client and PDFium wasm embedded.
// Usage: bun scripts/compile.ts [bun-linux-x64 bun-linux-arm64 bun-windows-x64 bun-darwin-x64 bun-darwin-arm64 ...]
import { Glob } from "bun";
import { join, relative } from "node:path";
import { rm } from "node:fs/promises";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const entry = join(root, "server", "standalone.gen.ts");
const version = process.env.VERSION ?? (await Bun.file(join(root, "package.json")).json()).version;
const targets = process.argv.slice(2);

const files = [...new Glob("**/*").scanSync({ cwd: dist })].sort();
if (!files.includes("index.html")) throw new Error("dist/index.html missing: run `bun run build` first");
const lines = files.map((f, i) => `import a${i} from ${JSON.stringify("../dist/" + f)} with { type: "file" };`);
lines.push(
  `(globalThis as Record<string, unknown>).__PDFPROC_ASSETS__ = {${files.map((f, i) => `${JSON.stringify(f)}: a${i}`).join(", ")}};`,
  `await import("./index.ts");`,
);
await Bun.write(entry, lines.join("\n") + "\n");

try {
  for (const target of targets.length ? targets : [undefined]) {
    const name = target ? `pdf-proc-web-${version}-${target.replace(/^bun-/, "")}` : "pdf-proc-web";
    const outfile = join(root, "release", target?.includes("windows") ? `${name}.exe` : name);
    const result = await Bun.build({
      entrypoints: [entry, join(root, "server", "worker.ts")],
      compile: target ? { target: target as Bun.Build.CompileTarget, outfile } : { outfile },
      minify: true,
      sourcemap: "none",
    });
    if (!result.success) {
      for (const log of result.logs) console.error(log);
      process.exit(1);
    }
    console.log("built", relative(process.cwd(), outfile));
  }
} finally {
  await rm(entry, { force: true });
}
