import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";

// the app's version (package.json), written into the splash screen
const VERSION = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// Builds into dist/; scripts/release.sh copies it into ../docs, which GitHub Pages serves.
export default defineConfig({
  base: "./",
  plugins: [vue(), { name: "app-version", transformIndexHtml: (html) => html.replaceAll("%APP_VERSION%", VERSION) }],
  build: {
    outDir: "dist", emptyOutDir: true, assetsDir: "assets", chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // Ionic and Vue in their own file: it rarely changes, so phones keep it cached across app updates
        manualChunks: (id) => (/node_modules\/(@ionic|@stencil|ionicons|vue|@vue|vue-router)\//.test(id) ? "vendor" : undefined),
      },
    },
  },
});
