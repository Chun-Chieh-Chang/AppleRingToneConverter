import { convertMedia, isEngineLoaded, probeAndExtractPreview } from "./ffmpeg-service.js";
import { createTimeline } from "./timeline.js";
import {
  LOCKED_DURATION,
  canShareAudioFile,
  computeLockedWindow,
  formatFileSize,
  formatTrimTime,
  isShareAbortError,
  sanitizeDownloadName,
  validateTrimRange,
} from "./time-utils.js";

const LARGE_FILE_BYTES = 150 * 1024 * 1024;
const THEME_STORAGE_KEY = "arc-theme";

const els = {
  themeToggle: document.getElementById("theme-toggle"),
  themeIcon: document.getElementById("theme-icon"),
  engineBadge: document.getElementById("engine-badge"),
  fileInput: document.getElementById("file-input"),
  dropzone: document.getElementById("dropzone"),
  fileMeta: document.getElementById("file-meta"),
  fileName: document.getElementById("file-name"),
  fileDetails: document.getElementById("file-details"),
  replaceFileBtn: document.getElementById("replace-file-btn"),
  sizeWarning: document.getElementById("size-warning"),
  fileError: document.getElementById("file-error"),
  probeStatus: document.getElementById("probe-status"),
  previewCard: document.getElementById("preview-card"),
  videoPlayer: document.getElementById("video-player"),
  audioPlayer: document.getElementById("audio-player"),
  previewFallbackNote: document.getElementById("preview-fallback-note"),
  optionsCard: document.getElementById("options-card"),
  outputFormat: document.getElementById("output-format"),
  enableTrim: document.getElementById("enable-trim"),
  trimSection: document.getElementById("trim-section"),
  lock30s: document.getElementById("lock-30s"),
  trimInfo: document.getElementById("trim-info"),
  trimWarning: document.getElementById("trim-warning"),
  timelineContainer: document.getElementById("timeline-container"),
  customInputs: document.getElementById("custom-inputs"),
  customStartInput: document.getElementById("custom-start-input"),
  customEndInput: document.getElementById("custom-end-input"),
  readoutStart: document.getElementById("readout-start"),
  readoutEnd: document.getElementById("readout-end"),
  readoutLength: document.getElementById("readout-length"),
  auditionBtn: document.getElementById("audition-btn"),
  actionCard: document.getElementById("action-card"),
  convertBtn: document.getElementById("convert-btn"),
  progressPanel: document.getElementById("progress-panel"),
  progressStatus: document.getElementById("progress-status"),
  progressPercent: document.getElementById("progress-percent"),
  progressBarWrap: document.getElementById("progress-bar-wrap"),
  progressFill: document.getElementById("progress-fill"),
  convertError: document.getElementById("convert-error"),
  resultPanel: document.getElementById("result-panel"),
  downloadLink: document.getElementById("download-link"),
  shareBtn: document.getElementById("share-btn"),
  shareError: document.getElementById("share-error"),
  resultPlayer: document.getElementById("result-player"),
};

const appState = {
  file: null,
  mediaUrl: null,
  resultUrl: null,
  resultFile: null,
  duration: 0,
  isVideo: false,
  startSeconds: 0,
  endSeconds: 30,
  auditioning: false,
  converting: false,
};

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const active = saved || (prefersDark ? "dark" : "light");
  applyTheme(active);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  els.themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  els.themeToggle.setAttribute(
    "aria-label",
    theme === "dark" ? "切換至淺色主題" : "切換至深色主題"
  );
}

els.themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_STORAGE_KEY, next);
  applyTheme(next);
});

function getActivePlayer() {
  return !els.videoPlayer.hidden ? els.videoPlayer : els.audioPlayer;
}

function stopAudition() {
  const player = getActivePlayer();
  if (appState.auditioning && !player.paused) {
    player.pause();
  }
  appState.auditioning = false;
  timeline.setPlayhead(null);
  els.auditionBtn.textContent = "▶️ 立即試聽選定鈴聲片段";
}

function startAudition() {
  const validation = validateTrimRange(appState.startSeconds, appState.endSeconds, appState.duration);
  if (!validation.valid) {
    return;
  }
  const player = getActivePlayer();
  if (!player.src) return;

  appState.auditioning = true;
  els.auditionBtn.textContent = "⏹️ 停止試聽";
  player.currentTime = appState.startSeconds;
  timeline.setPlayhead(appState.startSeconds);
  const playPromise = player.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise.catch(() => {
      stopAudition();
    });
  }
}

for (const player of [els.videoPlayer, els.audioPlayer]) {
  player.addEventListener("timeupdate", () => {
    if (!appState.auditioning) return;
    timeline.setPlayhead(player.currentTime);
    if (player.currentTime >= appState.endSeconds) {
      player.pause();
      stopAudition();
    }
  });
  player.addEventListener("ended", () => {
    if (appState.auditioning) {
      stopAudition();
    }
  });
}

const timeline = createTimeline(els.timelineContainer, {
  onChange({ start, end }) {
    appState.startSeconds = start;
    appState.endSeconds = end;
    syncReadoutsAndValidation();
  },
  onCommit({ start, end }) {
    appState.startSeconds = start;
    appState.endSeconds = end;
    syncReadoutsAndValidation();
    if (appState.auditioning) {
      startAudition();
    }
  },
});

function revokeUrl(key) {
  if (appState[key]) {
    URL.revokeObjectURL(appState[key]);
    appState[key] = null;
  }
}

function clearResult() {
  stopAudition();
  revokeUrl("resultUrl");
  appState.resultFile = null;
  els.resultPanel.hidden = true;
  els.shareBtn.hidden = true;
  els.shareError.hidden = true;
  els.resultPlayer.removeAttribute("src");
  els.resultPlayer.load();
  els.convertError.hidden = true;
}

function showFileError(message) {
  els.fileError.textContent = message;
  els.fileError.hidden = false;
  els.previewCard.hidden = true;
  els.optionsCard.hidden = true;
  els.actionCard.hidden = true;
}

function updateEngineBadge() {
  if (isEngineLoaded()) {
    els.engineBadge.textContent = "轉檔引擎就緒";
  }
}

function syncTrimStateAndUi({ resetSelection = false } = {}) {
  const enableTrim = els.enableTrim.checked;
  const lock30s = els.lock30s.checked;
  const duration = appState.duration;

  els.trimSection.hidden = !enableTrim;
  els.trimInfo.hidden = true;
  els.trimWarning.hidden = true;

  if (!enableTrim) {
    stopAudition();
    els.convertBtn.disabled = appState.converting;
    return;
  }

  if (lock30s) {
    const requestedStart = resetSelection ? 0 : appState.startSeconds;
    const locked = computeLockedWindow(duration, requestedStart, LOCKED_DURATION);
    appState.startSeconds = locked.start;
    appState.endSeconds = locked.end;

    els.customInputs.hidden = true;

    if (locked.mode === "shorter") {
      els.timelineContainer.hidden = true;
      els.trimInfo.textContent = "素材不足 30 秒，將保留完整長度。取消勾選鎖定可自訂剪輯。";
      els.trimInfo.hidden = false;
    } else if (locked.mode === "exact") {
      els.timelineContainer.hidden = true;
      els.trimInfo.textContent = "目前可選起點為 0 秒，將使用完整 30 秒長度。";
      els.trimInfo.hidden = false;
    } else {
      els.timelineContainer.hidden = false;
      timeline.update({
        mode: "locked",
        duration,
        start: locked.start,
        end: locked.end,
        lockedDuration: LOCKED_DURATION,
      });
    }
  } else {
    if (resetSelection) {
      appState.startSeconds = 0;
      appState.endSeconds = Math.min(LOCKED_DURATION, duration);
    } else {
      appState.startSeconds = Math.min(Math.max(appState.startSeconds, 0), duration);
      appState.endSeconds = Math.min(Math.max(appState.endSeconds, 0), duration);
    }
    els.timelineContainer.hidden = false;
    els.customInputs.hidden = false;
    els.customStartInput.max = String(Number(duration.toFixed(2)));
    els.customEndInput.max = String(Number(duration.toFixed(2)));
    timeline.update({
      mode: "custom",
      duration,
      start: appState.startSeconds,
      end: appState.endSeconds,
    });
  }

  syncReadoutsAndValidation();
}

function syncReadoutsAndValidation() {
  const start = appState.startSeconds;
  const end = appState.endSeconds;
  const clipLength = Math.max(0, end - start);

  els.readoutStart.textContent = formatTrimTime(start);
  els.readoutEnd.textContent = formatTrimTime(end);
  els.readoutLength.textContent = `${clipLength.toFixed(2)} 秒`;

  if (!els.customInputs.hidden) {
    els.customStartInput.value = start.toFixed(2).replace(/\.00$/, "");
    els.customEndInput.value = end.toFixed(2).replace(/\.00$/, "");
  }

  const validation = validateTrimRange(start, end, appState.duration);
  if (!validation.valid) {
    els.trimWarning.textContent = validation.reason;
    els.trimWarning.hidden = false;
    els.auditionBtn.disabled = true;
    els.convertBtn.disabled = true;
  } else {
    els.trimWarning.hidden = true;
    els.auditionBtn.disabled = false;
    els.convertBtn.disabled = appState.converting;
  }
}

function probeNativeElement(file, url) {
  const name = file.name.toLowerCase();
  const isVideoHint = /\.(mp4|mov|webm|mkv|avi)$/.test(name) || file.type.startsWith("video/");
  const probeEl = document.createElement(isVideoHint ? "video" : "audio");
  probeEl.preload = "metadata";

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      probeEl.removeAttribute("src");
      probeEl.load();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish({ ok: false }), 5000);
    probeEl.addEventListener(
      "loadedmetadata",
      () => {
        window.clearTimeout(timer);
        const duration = probeEl.duration;
        if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
          finish({
            ok: true,
            duration,
            isVideo: isVideoHint && probeEl.videoWidth > 0,
          });
        } else {
          finish({ ok: false });
        }
      },
      { once: true }
    );
    probeEl.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        finish({ ok: false });
      },
      { once: true }
    );
    probeEl.src = url;
  });
}

async function handleSelectedFile(file) {
  if (!file) return;

  clearResult();
  revokeUrl("mediaUrl");
  appState.file = file;
  appState.duration = 0;

  els.fileError.hidden = true;
  els.probeStatus.hidden = true;
  els.previewFallbackNote.hidden = true;
  els.sizeWarning.hidden = true;

  els.fileMeta.hidden = false;
  els.fileName.textContent = file.name;
  els.fileDetails.textContent = `${formatFileSize(file.size)}・正在解析媒體資訊...`;

  if (file.size > LARGE_FILE_BYTES) {
    els.sizeWarning.textContent =
      "提醒：此檔案超過 150 MB，在手機瀏覽器內轉檔可能受限於記憶體容量；建議改用電腦瀏覽器或較短片段進行轉檔。";
    els.sizeWarning.hidden = false;
  }

  const objectUrl = URL.createObjectURL(file);
  appState.mediaUrl = objectUrl;

  const nativeProbe = await probeNativeElement(file, objectUrl);

  if (nativeProbe.ok) {
    appState.duration = nativeProbe.duration;
    appState.isVideo = nativeProbe.isVideo;
    mountPreviewPlayer({ url: objectUrl, isVideo: nativeProbe.isVideo, fallbackNote: "" });
  } else {
    els.probeStatus.textContent = "瀏覽器原生無法直接解碼此容器，正在啟動本機引擎解析...";
    els.probeStatus.hidden = false;
    try {
      const probed = await probeAndExtractPreview({
        file,
        onStatus: (msg) => {
          els.probeStatus.textContent = msg;
        },
      });
      updateEngineBadge();
      els.probeStatus.hidden = true;

      if (!probed.duration || probed.duration <= 0 || !probed.hasAudio || !probed.previewBlob) {
        showFileError("無法讀取有效的音軌或媒體長度，請重新選擇可播放的影音檔案。");
        els.fileDetails.textContent = `${formatFileSize(file.size)}・無法解析`;
        return;
      }

      revokeUrl("mediaUrl");
      appState.mediaUrl = URL.createObjectURL(probed.previewBlob);
      appState.duration = probed.duration;
      appState.isVideo = probed.hasVideo;
      mountPreviewPlayer({
        url: appState.mediaUrl,
        isVideo: false,
        fallbackNote: "提示：此視訊格式瀏覽器無法直接播放畫面，已透過本機引擎產生音訊預覽。",
      });
    } catch {
      els.probeStatus.hidden = true;
      showFileError("無法讀取檔案長度，請重新選擇可播放的影音檔案。");
      els.fileDetails.textContent = `${formatFileSize(file.size)}・無法解析`;
      return;
    }
  }

  els.fileDetails.textContent = `${formatFileSize(file.size)}・長度 ${formatTrimTime(appState.duration)}`;
  els.previewCard.hidden = false;
  els.optionsCard.hidden = false;
  els.actionCard.hidden = false;

  syncTrimStateAndUi({ resetSelection: true });
}

function mountPreviewPlayer({ url, isVideo, fallbackNote }) {
  els.videoPlayer.pause();
  els.audioPlayer.pause();
  els.videoPlayer.removeAttribute("src");
  els.audioPlayer.removeAttribute("src");

  if (isVideo) {
    els.audioPlayer.hidden = true;
    els.videoPlayer.hidden = false;
    els.videoPlayer.src = url;
  } else {
    els.videoPlayer.hidden = true;
    els.audioPlayer.hidden = false;
    els.audioPlayer.src = url;
  }

  if (fallbackNote) {
    els.previewFallbackNote.textContent = fallbackNote;
    els.previewFallbackNote.hidden = false;
  } else {
    els.previewFallbackNote.hidden = true;
  }
}

function openFilePicker() {
  els.fileInput.value = "";
  els.fileInput.click();
}

els.dropzone.addEventListener("click", openFilePicker);
els.replaceFileBtn.addEventListener("click", openFilePicker);

els.fileInput.addEventListener("change", () => {
  const file = els.fileInput.files?.[0];
  if (file) {
    handleSelectedFile(file);
  }
});

els.dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  els.dropzone.classList.add("is-dragover");
});

els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("is-dragover");
});

els.dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  els.dropzone.classList.remove("is-dragover");
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    handleSelectedFile(file);
  }
});

els.enableTrim.addEventListener("change", () => {
  syncTrimStateAndUi({ resetSelection: false });
});

els.lock30s.addEventListener("change", () => {
  syncTrimStateAndUi({ resetSelection: false });
});

function handleCustomInputChange() {
  const start = Number(els.customStartInput.value);
  const end = Number(els.customEndInput.value);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return;

  appState.startSeconds = Math.min(Math.max(start, 0), appState.duration);
  appState.endSeconds = Math.min(Math.max(end, 0), appState.duration);
  timeline.update({
    mode: "custom",
    duration: appState.duration,
    start: appState.startSeconds,
    end: appState.endSeconds,
  });
  syncReadoutsAndValidation();
}

els.customStartInput.addEventListener("change", handleCustomInputChange);
els.customEndInput.addEventListener("change", handleCustomInputChange);

els.auditionBtn.addEventListener("click", () => {
  if (appState.auditioning) {
    stopAudition();
  } else {
    startAudition();
  }
});

function setProgress(ratio, statusText) {
  const pct = Math.round(Math.min(Math.max(ratio, 0), 1) * 100);
  els.progressPanel.hidden = false;
  els.progressStatus.textContent = statusText;
  els.progressPercent.textContent = `${pct}%`;
  els.progressFill.style.width = `${pct}%`;
  els.progressBarWrap.setAttribute("aria-valuenow", String(pct));
}

els.convertBtn.addEventListener("click", async () => {
  if (!appState.file || appState.converting) return;

  const enableTrim = els.enableTrim.checked;
  if (enableTrim) {
    const validation = validateTrimRange(appState.startSeconds, appState.endSeconds, appState.duration);
    if (!validation.valid) {
      els.trimWarning.textContent = validation.reason;
      els.trimWarning.hidden = false;
      return;
    }
  }

  clearResult();
  appState.converting = true;
  els.convertBtn.disabled = true;
  setProgress(0.05, "正在準備本機轉檔引擎...");

  try {
    const outputExt = els.outputFormat.value;
    const blob = await convertMedia({
      file: appState.file,
      outputExt,
      enableTrim,
      startSeconds: appState.startSeconds,
      endSeconds: appState.endSeconds,
      duration: appState.duration,
      onStatus: (msg) => {
        els.progressStatus.textContent = msg;
      },
      onProgress: (ratio) => {
        setProgress(ratio, els.progressStatus.textContent);
      },
    });
    updateEngineBadge();

    const downloadName = sanitizeDownloadName(appState.file.name, outputExt);
    const resultUrl = URL.createObjectURL(blob);
    const resultFile = new File([blob], downloadName, { type: "audio/mp4" });
    appState.resultUrl = resultUrl;
    appState.resultFile = resultFile;

    els.downloadLink.href = resultUrl;
    els.downloadLink.download = downloadName;
    els.downloadLink.textContent = `⬇️ 下載 ${downloadName}`;
    els.shareBtn.hidden = !canShareAudioFile(navigator, resultFile);
    els.shareError.hidden = true;
    els.resultPlayer.src = resultUrl;
    els.resultPanel.hidden = false;
    setProgress(1, "轉檔完成");
  } catch (err) {
    els.convertError.textContent = err instanceof Error ? err.message : "無法完成轉檔，請調整區間或更換檔案。";
    els.convertError.hidden = false;
    els.progressPanel.hidden = true;
  } finally {
    appState.converting = false;
    syncTrimStateAndUi({ resetSelection: false });
  }
});

els.shareBtn.addEventListener("click", async () => {
  if (!appState.resultFile) return;
  els.shareError.hidden = true;
  try {
    await navigator.share({
      title: appState.resultFile.name,
      files: [appState.resultFile],
    });
  } catch (err) {
    if (!isShareAbortError(err)) {
      els.shareError.textContent = "無法開啟系統分享選單，請改用上方下載按鈕儲存檔案。";
      els.shareError.hidden = false;
    }
  }
});

initTheme();
