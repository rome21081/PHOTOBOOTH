import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import { defaultMovingPhotoViewer } from "./src/services/movingPhotoViewerConfig.js";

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

function movingPhotoAssets(mode) {
  return {
    name: "moving-photo-assets",
    async generateBundle() {
      if (mode === "desktop") {
        const config = loadEnv(mode, process.cwd());
        const viewer = new URL(config.VITE_MOVING_PHOTO_VIEWER_URL || defaultMovingPhotoViewer);
        if (viewer.protocol !== "https:" || viewer.username || viewer.password) {
          throw new Error("VITE_MOVING_PHOTO_VIEWER_URL must be a public HTTPS URL.");
        }
        this.emitFile({ type: "asset", fileName: "viewer-origin.txt", source: viewer.origin });
      } else {
        const license = await readFile(new URL("./src/vendor/mindar/package/LICENSE", import.meta.url), "utf8");
        this.emitFile({ type: "asset", fileName: "licenses/mindar.txt", source: license });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), fontLicenses, movingPhotoAssets(mode)],
  css: {
    postcss: { plugins: [tailwindcss()] },
  },
  build: {
    outDir: mode === "desktop" ? "desktop/dist" : "dist",
    copyPublicDir: mode !== "desktop",
    rolldownOptions: {
      input: mode === "desktop" ? fileURLToPath(new URL("./index.html", import.meta.url)) : {
        booth: fileURLToPath(new URL("./index.html", import.meta.url)),
        replay: fileURLToPath(new URL("./replay.html", import.meta.url)),
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
}));
