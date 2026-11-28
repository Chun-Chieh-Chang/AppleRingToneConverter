import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFfmpegArgs,
  canShareAudioFile,
  computeLockedWindow,
  formatFileSize,
  formatSeconds,
  formatTrimTime,
  isShareAbortError,
  sanitizeDownloadName,
  validateTrimRange,
} from "../src/time-utils.js";

test("formatSeconds formats integer seconds and rejects invalid inputs", () => {
  assert.equal(formatSeconds(0), "00:00:00");
  assert.equal(formatSeconds(65), "00:01:05");
  assert.equal(formatSeconds(3661), "01:01:01");
  assert.throws(() => formatSeconds(-1), RangeError);
  assert.throws(() => formatSeconds(Number.NaN), RangeError);
});

test("formatTrimTime formats whole and fractional seconds cleanly", () => {
  assert.equal(formatTrimTime(0), "00:00:00");
  assert.equal(formatTrimTime(30), "00:00:30");
  assert.equal(formatTrimTime(12.75), "00:00:12.75");
  assert.equal(formatTrimTime(75.05), "00:01:15.05");
});

test("computeLockedWindow handles boundary durations and clamping", () => {
  assert.deepEqual(computeLockedWindow(0.75, 0), {
    start: 0,
    end: 0.75,
    adjustable: false,
    mode: "shorter",
  });
  assert.deepEqual(computeLockedWindow(28, 5), {
    start: 0,
    end: 28,
    adjustable: false,
    mode: "shorter",
  });
  assert.deepEqual(computeLockedWindow(30, 0), {
    start: 0,
    end: 30,
    adjustable: false,
    mode: "exact",
  });
  assert.deepEqual(computeLockedWindow(30.9, 0), {
    start: 0,
    end: 30,
    adjustable: true,
    mode: "locked",
  });
  assert.deepEqual(computeLockedWindow(30.9, 5), {
    start: 0.9,
    end: 30.9,
    adjustable: true,
    mode: "locked",
  });
  assert.deepEqual(computeLockedWindow(60, 12.75), {
    start: 12.75,
    end: 42.75,
    adjustable: true,
    mode: "locked",
  });
  assert.throws(() => computeLockedWindow(0, 0), RangeError);
  assert.throws(() => computeLockedWindow(-5, 0), RangeError);
});

test("validateTrimRange catches invalid and empty ranges", () => {
  assert.equal(validateTrimRange(0, 30, 45).valid, true);
  assert.equal(validateTrimRange(4, 4, 31).valid, false);
  assert.equal(validateTrimRange(10, 5, 31).valid, false);
  assert.equal(validateTrimRange(-1, 10, 31).valid, false);
  assert.equal(validateTrimRange(0, 35, 31).valid, false);
  assert.equal(validateTrimRange(0, 10, 0).valid, false);
});

test("buildFfmpegArgs generates trimmed and full-length ipod/aac args", () => {
  assert.deepEqual(
    buildFfmpegArgs({
      inputName: "input.mp3",
      outputName: "out.m4r",
      enableTrim: true,
      startSeconds: 12.75,
      endSeconds: 42.75,
      duration: 60,
    }),
    ["-y", "-ss", "12.75", "-i", "input.mp3", "-t", "30.00", "-vn", "-c:a", "aac", "-b:a", "256k", "-f", "ipod", "out.m4r"]
  );

  assert.deepEqual(
    buildFfmpegArgs({
      inputName: "input.mp3",
      outputName: "out.m4a",
      enableTrim: false,
    }),
    ["-y", "-i", "input.mp3", "-vn", "-c:a", "aac", "-b:a", "256k", "-f", "ipod", "out.m4a"]
  );

  assert.throws(
    () =>
      buildFfmpegArgs({
        inputName: "input.mp3",
        outputName: "out.m4r",
        enableTrim: true,
        startSeconds: 10,
        endSeconds: 10,
        duration: 30,
      }),
    RangeError
  );
});

test("sanitizeDownloadName and formatFileSize behave deterministically", () => {
  assert.equal(sanitizeDownloadName("My Song.mp3", ".m4r"), "My Song.m4r");
  assert.equal(sanitizeDownloadName("clip:1/test.wav", ".m4a"), "clip_1_test.m4a");
  assert.throws(() => sanitizeDownloadName("song.mp3", ".exe"), RangeError);
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(2048), "2.0 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5.0 MB");
});

test("canShareAudioFile and isShareAbortError handle Web Share feature detection safely", () => {
  const sampleFile = { name: "ring.m4r", size: 1234 };
  assert.equal(canShareAudioFile(null, sampleFile), false);
  assert.equal(canShareAudioFile({ share: () => {} }, sampleFile), false);
  assert.equal(
    canShareAudioFile(
      { share: async () => {}, canShare: () => false },
      sampleFile
    ),
    false
  );
  assert.equal(
    canShareAudioFile(
      {
        share: async () => {},
        canShare: () => {
          throw new TypeError("unsupported");
        },
      },
      sampleFile
    ),
    false
  );
  assert.equal(
    canShareAudioFile(
      { share: async () => {}, canShare: ({ files }) => files?.length === 1 },
      sampleFile
    ),
    true
  );
  assert.equal(canShareAudioFile({ share: async () => {}, canShare: () => true }, null), false);
  assert.equal(isShareAbortError({ name: "AbortError" }), true);
  assert.equal(isShareAbortError({ name: "NotAllowedError" }), false);
  assert.equal(isShareAbortError(null), false);
});

