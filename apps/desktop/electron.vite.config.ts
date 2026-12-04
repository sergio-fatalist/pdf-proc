import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import root from "../../package.json" with { type: "json" };

const alias = { "@": resolve(import.meta.dirname, "src") };

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      // Workspace packages and PDFium bindings are bundled, so the packaged app ships no node_modules.
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, "src/main/index.ts"),
          "stamp-worker": resolve(import.meta.dirname, "src/main/stamp-worker.ts"),
        },
        output: { format: "es" },
      },
    },
  },
  preload: {
    resolve: { alias },
    build: {
      externalizeDeps: false,
      // Sandboxed preloads must be CommonJS.
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    resolve: { alias },
    define: { __REPO_URL__: JSON.stringify(root.repository.url) },
  },
});
