// Embeds the MuPDF wasm into `bun build --compile` binaries; must be imported before "mupdf".
// mupdf exports only ".", so the file is reached through the core package's node_modules link.
// Synchronous read on purpose: a top-level await here would let "mupdf" initialize first.
import { readFileSync } from "node:fs";
import wasmPath from "../../../packages/core/node_modules/mupdf/dist/mupdf-wasm.wasm" with { type: "file" };

(globalThis as Record<string, unknown>).$libmupdf_wasm_Module = { wasmBinary: readFileSync(wasmPath as unknown as string) };
