import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(rootDir, "src");
const distDir = resolve(rootDir, "dist");
const ffmpegEsmDir = resolve(rootDir, "node_modules", "@ffmpeg", "ffmpeg", "dist", "esm");
const coreEsmDir = resolve(rootDir, "node_modules", "@ffmpeg", "core", "dist", "esm");

for (const requiredDir of [srcDir, ffmpegEsmDir, coreEsmDir]) {
  if (!existsSync(requiredDir)) {
    throw new Error(`Required directory missing: ${requiredDir}`);
  }
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

cpSync(srcDir, distDir, { recursive: true });
cpSync(ffmpegEsmDir, resolve(distDir, "vendor", "ffmpeg"), { recursive: true });
cpSync(coreEsmDir, resolve(distDir, "vendor", "ffmpeg-core"), { recursive: true });
writeFileSync(resolve(distDir, ".nojekyll"), "");

const requiredOutputs = [
  "index.html",
  "styles.css",
  "app.js",
  "time-utils.js",
  "timeline.js",
  "ffmpeg-service.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "vendor/ffmpeg/index.js",
  "vendor/ffmpeg/worker.js",
  "vendor/ffmpeg-core/ffmpeg-core.js",
  "vendor/ffmpeg-core/ffmpeg-core.wasm",
  ".nojekyll",
];

for (const relPath of requiredOutputs) {
  const fullPath = resolve(distDir, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing build output: ${relPath}`);
  }
  if (relPath !== ".nojekyll" && statSync(fullPath).size === 0) {
    throw new Error(`Empty build output: ${relPath}`);
  }
}

console.log(`Built static web bundle into ${distDir} (${requiredOutputs.length} verified artifacts).`);
