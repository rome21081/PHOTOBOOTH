import { readFile } from "node:fs/promises";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";

const fontLicenses = {
  name: "font-licenses",
  async generateBundle() {
    for (const family of ["comfortaa", "inter"]) {
      const license = new URL(`./node_modules/@fontsource/${family}/LICENSE`, import.meta.url);
      this.emitFile({
        type: "asset",
        fileName: `licenses/${family}.txt`,
        source: await readFile(license, "utf8"),
      });
    }
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), fontLicenses],
  css: {
    postcss: { plugins: [tailwindcss()] },
  },
  build: {
    outDir: mode === "desktop" ? "desktop/dist" : "dist",
    copyPublicDir: mode !== "desktop",
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
}));
