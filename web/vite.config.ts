import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(import.meta.dirname),
  base: "./",
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "../dist/ui"),
    emptyOutDir: true,
  },
  server: {
    port: 5179,
    proxy: {
      "/api": "http://127.0.0.1:4729",
    },
  },
});
