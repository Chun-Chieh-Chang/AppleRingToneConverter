import { FFmpeg } from "./vendor/ffmpeg/index.js";
import { buildFfmpegArgs } from "./time-utils.js";

let ffmpegInstance = null;
let loadPromise = null;
let busy = false;

function getExtension(filename) {
  const match = String(filename || "").toLowerCase().match(/(\.[a-z0-9]+)$/);
  return match ? match[1] : ".bin";
}

function parseDurationFromLogs(logs) {
  const joined = logs.join("\n");
  const match = joined.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  let duration = 0;
  if (match) {
    const [, h, m, s] = match;
    duration = Number(h) * 3600 + Number(m) * 60 + Number(s);
  }
  const hasVideo = /Stream.*Video:/i.test(joined);
  const hasAudio = /Stream.*Audio:/i.test(joined);
  return { duration, hasVideo, hasAudio };
}

/**
 * Lazy-load the single-threaded FFmpeg.wasm worker using same-origin vendor assets.
 */
export async function ensureLoaded(onStatus) {
  if (ffmpegInstance?.loaded) {
    return ffmpegInstance;
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    onStatus?.("正在載入本機轉檔引擎（首次開啟約 30 MB，之後瀏覽器將自動快取）...");
    const ffmpeg = new FFmpeg();
    const classWorkerURL = new URL("./vendor/ffmpeg/worker.js", import.meta.url).href;
    const coreURL = new URL("./vendor/ffmpeg-core/ffmpeg-core.js", import.meta.url).href;
    const wasmURL = new URL("./vendor/ffmpeg-core/ffmpeg-core.wasm", import.meta.url).href;

    await ffmpeg.load({
      classWorkerURL,
      coreURL,
      wasmURL,
    });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })().catch((err) => {
    loadPromise = null;
    ffmpegInstance = null;
    throw err;
  });

  return loadPromise;
}

export function isEngineLoaded() {
  return Boolean(ffmpegInstance?.loaded);
}

/**
 * Transcode the user-selected file in browser memory via FFmpeg.wasm.
 */
export async function convertMedia({
  file,
  outputExt,
  enableTrim,
  startSeconds,
  endSeconds,
  duration,
  onStatus,
  onProgress,
}) {
  if (busy) {
    throw new Error("目前已有轉檔作業正在進行，請稍候完成。");
  }
  busy = true;

  const ext = getExtension(file?.name);
  const inputName = `input_${Date.now()}${ext}`;
  const outputName = `output_${Date.now()}${outputExt}`;
  const logLines = [];
  let ffmpeg = null;

  const logHandler = ({ message }) => {
    logLines.push(message);
    if (logLines.length > 60) {
      logLines.shift();
    }
  };
  const progressHandler = ({ progress }) => {
    if (typeof progress === "number" && Number.isFinite(progress)) {
      const clamped = Math.min(Math.max(progress, 0), 1);
      onProgress?.(clamped);
    }
  };

  try {
    ffmpeg = await ensureLoaded(onStatus);
    onStatus?.("正在讀取影音檔案至瀏覽器記憶體...");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await ffmpeg.writeFile(inputName, bytes);

    const args = buildFfmpegArgs({
      inputName,
      outputName,
      enableTrim,
      startSeconds,
      endSeconds,
      duration,
    });

    ffmpeg.on("log", logHandler);
    ffmpeg.on("progress", progressHandler);

    onStatus?.("正在進行 256k AAC 高品質編碼...");
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const tail = logLines.slice(-8).join(" | ");
      throw new Error(`FFmpeg 轉檔失敗（代碼 ${exitCode}）：${tail || "請確認檔案格式是否有效。"}`);
    }

    onProgress?.(1);
    onStatus?.("正在打包鈴聲檔案...");
    const outputData = await ffmpeg.readFile(outputName);
    if (!(outputData instanceof Uint8Array) || outputData.byteLength === 0) {
      throw new Error("轉檔結果為空，請重新嘗試或更換來源檔案。");
    }
    return new Blob([outputData], { type: "audio/mp4" });
  } finally {
    if (ffmpeg) {
      ffmpeg.off("log", logHandler);
      ffmpeg.off("progress", progressHandler);
      await ffmpeg.deleteFile(inputName).catch(() => {});
      await ffmpeg.deleteFile(outputName).catch(() => {});
    }
    busy = false;
  }
}

/**
 * Fallback media probe and preview audio extraction for formats browsers cannot natively decode (e.g., MKV, AVI).
 */
export async function probeAndExtractPreview({ file, onStatus }) {
  if (busy) {
    throw new Error("轉檔引擎忙碌中，請稍後再試。");
  }
  busy = true;

  const ext = getExtension(file?.name);
  const inputName = `probe_in_${Date.now()}${ext}`;
  const previewName = `probe_preview_${Date.now()}.mp3`;
  const logLines = [];
  let ffmpeg = null;

  const logHandler = ({ message }) => {
    logLines.push(message);
  };

  try {
    ffmpeg = await ensureLoaded(onStatus);
    onStatus?.("正在以本機引擎解析影音串流...");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await ffmpeg.writeFile(inputName, bytes);

    ffmpeg.on("log", logHandler);
    await ffmpeg.exec(["-i", inputName]);
    const info = parseDurationFromLogs(logLines);

    if (!info.duration || info.duration <= 0 || !info.hasAudio) {
      return { ...info, previewBlob: null };
    }

    onStatus?.("正在產生瀏覽器相容音訊預覽...");
    const previewCode = await ffmpeg.exec([
      "-y",
      "-i",
      inputName,
      "-vn",
      "-acodec",
      "libmp3lame",
      "-b:a",
      "128k",
      previewName,
    ]);
    if (previewCode !== 0) {
      return { ...info, previewBlob: null };
    }
    const data = await ffmpeg.readFile(previewName);
    const previewBlob = data instanceof Uint8Array && data.byteLength > 0
      ? new Blob([data], { type: "audio/mpeg" })
      : null;
    return { ...info, previewBlob };
  } finally {
    if (ffmpeg) {
      ffmpeg.off("log", logHandler);
      await ffmpeg.deleteFile(inputName).catch(() => {});
      await ffmpeg.deleteFile(previewName).catch(() => {});
    }
    busy = false;
  }
}
