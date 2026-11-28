export const LOCKED_DURATION = 30;
export const TICKS_PER_SECOND = 100;

/**
 * Format non-negative integer seconds into HH:MM:SS.
 */
export function formatSeconds(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`Expected non-negative finite seconds, got: ${seconds}`);
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

/**
 * Format seconds with centisecond precision when fractional (matching streamlit_app.py).
 */
export function formatTrimTime(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`Expected non-negative finite seconds, got: ${seconds}`);
  }
  const totalTicks = Math.round(seconds * TICKS_PER_SECOND);
  const whole = Math.floor(totalTicks / TICKS_PER_SECOND);
  const fraction = totalTicks % TICKS_PER_SECOND;
  const clock = formatSeconds(whole);
  return fraction === 0 ? clock : `${clock}.${String(fraction).padStart(2, "0")}`;
}

export function secondsToTicks(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new RangeError(`Expected non-negative finite seconds, got: ${seconds}`);
  }
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function ticksToSeconds(ticks) {
  if (typeof ticks !== "number" || !Number.isFinite(ticks) || ticks < 0) {
    throw new RangeError(`Expected non-negative finite ticks, got: ${ticks}`);
  }
  return Math.round(ticks) / TICKS_PER_SECOND;
}

/**
 * Compute clamped locked-duration window [start, end] for a media duration.
 */
export function computeLockedWindow(duration, requestedStart = 0, lockedDuration = LOCKED_DURATION) {
  if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) {
    throw new RangeError(`Media duration must be a positive finite number, got: ${duration}`);
  }
  if (typeof lockedDuration !== "number" || !Number.isFinite(lockedDuration) || lockedDuration <= 0) {
    throw new RangeError(`Locked duration must be positive, got: ${lockedDuration}`);
  }

  if (duration < lockedDuration) {
    return {
      start: 0,
      end: duration,
      adjustable: false,
      mode: "shorter",
    };
  }
  if (duration === lockedDuration) {
    return {
      start: 0,
      end: lockedDuration,
      adjustable: false,
      mode: "exact",
    };
  }

  const durationTicks = secondsToTicks(duration);
  const lengthTicks = secondsToTicks(lockedDuration);
  const maxStartTicks = Math.max(0, durationTicks - lengthTicks);
  const safeRequested = Number.isFinite(requestedStart) && requestedStart >= 0 ? requestedStart : 0;
  const clampedTicks = Math.min(Math.max(secondsToTicks(safeRequested), 0), maxStartTicks);

  return {
    start: ticksToSeconds(clampedTicks),
    end: ticksToSeconds(clampedTicks + lengthTicks),
    adjustable: true,
    mode: "locked",
  };
}

/**
 * Validate custom trim range against total media duration.
 */
export function validateTrimRange(start, end, duration) {
  if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) {
    return { valid: false, code: "INVALID_DURATION", reason: "無法讀取有效的媒體長度。" };
  }
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0) {
    return { valid: false, code: "INVALID_START", reason: "起點時間無效。" };
  }
  if (typeof end !== "number" || !Number.isFinite(end) || end <= 0) {
    return { valid: false, code: "INVALID_END", reason: "終點時間無效。" };
  }
  if (start > duration || end > duration + 0.01) {
    return { valid: false, code: "OUT_OF_BOUNDS", reason: "剪輯區間超出媒體總長度。" };
  }
  if (start >= end || Math.round((end - start) * TICKS_PER_SECOND) <= 0) {
    return { valid: false, code: "EMPTY_RANGE", reason: "請將終點拖到起點之後，再試聽或轉檔。" };
  }
  return { valid: true, code: "OK", reason: "" };
}

/**
 * Build FFmpeg CLI arguments for M4R/M4A encoding.
 */
export function buildFfmpegArgs({
  inputName,
  outputName,
  enableTrim = false,
  startSeconds = 0,
  endSeconds = 0,
  duration = null,
}) {
  if (!inputName || !outputName) {
    throw new Error("Both inputName and outputName are required.");
  }

  if (enableTrim) {
    const effectiveDuration = duration ?? endSeconds;
    const validation = validateTrimRange(startSeconds, endSeconds, effectiveDuration);
    if (!validation.valid) {
      throw new RangeError(validation.reason);
    }
    const startSecStr = startSeconds.toFixed(2);
    const clipDurationStr = (endSeconds - startSeconds).toFixed(2);
    return [
      "-y",
      "-ss",
      startSecStr,
      "-i",
      inputName,
      "-t",
      clipDurationStr,
      "-vn",
      "-c:a",
      "aac",
      "-b:a",
      "256k",
      "-f",
      "ipod",
      outputName,
    ];
  }

  return [
    "-y",
    "-i",
    inputName,
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    "-f",
    "ipod",
    outputName,
  ];
}

/**
 * Create a clean download filename with the target extension (.m4r or .m4a).
 */
export function sanitizeDownloadName(originalName, outputExt) {
  const allowedExts = new Set([".m4r", ".m4a"]);
  if (!allowedExts.has(outputExt)) {
    throw new RangeError(`Unsupported output extension: ${outputExt}`);
  }
  const rawName = String(originalName || "ringtone").trim();
  const stripped = rawName.replace(/\.[^./\\]+$/, "").replace(/[\\/:*?"<>|]/g, "_").trim();
  return `${stripped || "ringtone"}${outputExt}`;
}

/**
 * Format file size in human-readable units.
 */
export function formatFileSize(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Determine whether the current browser supports sharing a generated audio File via Web Share API.
 */
export function canShareAudioFile(nav, file) {
  if (!nav || typeof nav.share !== "function" || typeof nav.canShare !== "function" || !file) {
    return false;
  }
  try {
    return nav.canShare({ files: [file] }) === true;
  } catch {
    return false;
  }
}

/**
 * Check whether an error came from the user cancelling the native share sheet.
 */
export function isShareAbortError(err) {
  return Boolean(err && err.name === "AbortError");
}

