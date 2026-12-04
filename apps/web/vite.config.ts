import { defineConfig } from "vite";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  server: { proxy: { "/api": "http://127.0.0.1:8080" } },
  build: { outDir: "dist", emptyOutDir: true },
});
