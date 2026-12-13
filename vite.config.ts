import { defineConfig } from "vite";
import { build } from "esbuild";
import path from "node:path";
import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { vaultRouteIdPattern } from "./src/shared/vault-url";

export default defineConfig(({ mode }) => ({
  root: mode === "mobile" ? path.resolve("src/mobile") : undefined,
  // The same Markdown codec runs in the WebView and its worker. Use the package's
  // character table in both contexts; its browser-only entry creates a DOM element.
  resolve: { alias: { "decode-named-character-reference": fileURLToPath(import.meta.resolve("decode-named-character-reference")) } },
  publicDir: path.resolve("public"),
  plugins: [{
    name: "bundled-pdf-resources",
    async buildStart() {
      const source = path.dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")));
      const target = path.resolve("public/vendor/pdfjs");
      await mkdir(target, { recursive: true });
      await Promise.all(["cmaps", "standard_fonts", "wasm", "iccs"].map(dir =>
        cp(path.join(source, dir), path.join(target, dir), { recursive: true })));
    },
  }, {
    name: "notdown-ojs-sandbox",
    resolveId: id => ["virtual:notdown-ojs", "virtual:notdown-ojs-output"].includes(id) ? "\0" + id.slice(8) : undefined,
    async load(id) {
      if (!["\0notdown-ojs", "\0notdown-ojs-output"].includes(id)) return;
      const entry = id.endsWith("-output") ? "src/editor/ojs-output.ts" : "src/editor/ojs-runtime.ts";
      this.addWatchFile(path.resolve(entry));
      if (!id.endsWith("-output")) this.addWatchFile(path.resolve("src/editor/ojs-scheduler.ts"));
      const result = await build({ entryPoints: [entry], bundle: true, write: false, format: "iife", platform: "browser", target: "es2022", minify: true });
      return `export default ${JSON.stringify(result.outputFiles[0].text)}`;
    },
  }],
  server: {
    // Generated editor assets are prepared before startup. Watching their bulk
    // updates during a build can fail with EBUSY on Windows and stop the server.
    watch: { ignored: ["**/public/vendor", "**/public/vendor/**", "**/.run/**"] },
    proxy: {
      [`^/v/${vaultRouteIdPattern}/(api|assets)(/|$)`]: "http://127.0.0.1:4318",
      "/api": "http://127.0.0.1:4318",
      "/assets": "http://127.0.0.1:4318",
    },
  },
  build: {
    ...(mode === "mobile" ? { outDir: path.resolve(".run/android-frontend"), emptyOutDir: true }
      : process.env.NOTDOWN_E2E_FRONTEND_DIR ? { outDir: path.resolve(process.env.NOTDOWN_E2E_FRONTEND_DIR), emptyOutDir: true } : {}),
    assetsDir: "static",
    rollupOptions: {
      input: mode === "mobile" ? path.resolve("src/mobile/index.html") : { main: "index.html", lab: "markdown-lab.html", catalog: "block-catalog.html" },
      output: { manualChunks: { editor: ["prosemirror-view", "prosemirror-state", "prosemirror-model", "prosemirror-commands", "prosemirror-history", "prosemirror-schema-list"] } },
    },
  },
}));
