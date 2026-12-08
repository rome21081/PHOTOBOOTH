import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { packager } from "@electron/packager";

const require = createRequire(import.meta.url);
const { version } = require("electron/package.json");
const checksums = require("electron/checksums.json");
const { version: appVersion } = require("../desktop/package.json");
const out = path.resolve("release", appVersion);
const zipName = "YAKAP-Photobooth-Windows-x64.zip";

await mkdir(out, { recursive: true });
const [appDirectory] = await packager({
  dir: path.resolve("desktop"),
  out,
  platform: "win32",
  arch: "x64",
  electronVersion: version,
  download: { checksums },
  asar: true,
  overwrite: true,
});
execFileSync("tar.exe", ["-a", "-cf", zipName, path.basename(appDirectory)], {
  cwd: out,
  stdio: "inherit",
});
console.log(`Windows app ready at ${path.join(out, zipName)}`);
