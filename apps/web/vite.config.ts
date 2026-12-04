import { defineConfig } from "vite";
import root from "../../package.json" with { type: "json" };

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  define: { __REPO_URL__: JSON.stringify(root.repository.url) },
  server: { proxy: { "/api": "http://127.0.0.1:8080" } },
  build: { outDir: "dist", emptyOutDir: true },
});
