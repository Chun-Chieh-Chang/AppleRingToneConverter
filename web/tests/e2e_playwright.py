import http.server
import math
import os
import posixpath
import re
import shutil
import socketserver
import struct
import subprocess
import tempfile
import threading
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DIST_DIR = PROJECT_ROOT / "web" / "dist"
SCREENSHOT_DIR = Path(
    os.environ.get(
        "E2E_SCREENSHOT_DIR",
        r"C:\Users\3kids\.gemini\antigravity\brain\e8409f49-9da4-4824-8a4f-ffadcc055b90\screenshots",
    )
)
SUBPATH = "/AppleRingToneConverter/"


def probe_media_info(media_path: Path) -> dict:
    ffmpeg_bin = shutil.which("ffmpeg")
    assert ffmpeg_bin, "Host FFmpeg required to probe downloaded M4R/M4A artifacts"
    proc = subprocess.run(
        [ffmpeg_bin, "-i", str(media_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    stderr = proc.stderr or ""
    duration = 0.0
    match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    if match:
        h, m, s = match.groups()
        duration = int(h) * 3600 + int(m) * 60 + float(s)
    return {
        "duration": duration,
        "has_video": bool(re.search(r"Stream.*Video:", stderr)),
        "has_audio": bool(re.search(r"Stream.*Audio:", stderr)),
    }


def generate_sine_wav(path: Path, duration_sec: float, freq: float = 440.0, sample_rate: int = 8000):
    num_samples = round(sample_rate * duration_sec)
    frames = bytearray()
    for i in range(num_samples):
        val = int(12000 * math.sin(2 * math.pi * freq * (i / sample_rate)))
        frames.extend(struct.pack("<h", val))
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))


class SubpathHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        "": "application/octet-stream",
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if not clean.startswith(SUBPATH):
            return str(DIST_DIR / "__nonexistent_outside_subpath__")
        rel = clean[len(SUBPATH):]
        rel = posixpath.normpath(rel)
        parts = [p for p in rel.split("/") if p and p not in (".", "..")]
        target = DIST_DIR
        for p in parts:
            target = target / p
        return str(target)

    def log_message(self, format, *args):
        pass


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def check_responsive_invariants(page, label: str):
    metrics = page.evaluate(
        """() => {
            const overflow = document.documentElement.scrollWidth > window.innerWidth;
            const badTexts = [];
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                if (!node.nodeValue || !node.nodeValue.trim()) continue;
                const el = node.parentElement;
                if (!el) continue;
                const style = window.getComputedStyle(el);
                if (style.display === "none" || style.visibility === "hidden") continue;
                if (el.closest("[hidden], .sr-only")) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;
                const fs = parseFloat(style.fontSize);
                if (fs < 14) {
                    badTexts.push({ tag: el.tagName, text: node.nodeValue.trim().slice(0, 30), fontSize: fs });
                }
            }
            const badControls = [];
            for (const el of document.querySelectorAll("button, select, input[type='number'], a.btn, summary, label.checkbox-card")) {
                const style = window.getComputedStyle(el);
                if (style.display === "none" || style.visibility === "hidden" || el.closest("[hidden]")) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) continue;
                if (rect.height < 44 || rect.width < 44) {
                    badControls.push({
                        tag: el.tagName,
                        id: el.id || el.className,
                        width: Math.round(rect.width),
                        height: Math.round(rect.height),
                    });
                }
            }
            return {
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                overflow,
                badTexts,
                badControls,
            };
        }"""
    )
    assert not metrics["overflow"], f"[{label}] Horizontal overflow: {metrics}"
    assert not metrics["badTexts"], f"[{label}] Text < 14px found: {metrics['badTexts']}"
    assert not metrics["badControls"], f"[{label}] Interactive controls < 44px found: {metrics['badControls']}"
    return metrics


def run_e2e():
    assert DIST_DIR.exists(), f"Build directory missing: {DIST_DIR}"
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)

    server = ThreadedServer(("127.0.0.1", 0), SubpathHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base_url = f"http://127.0.0.1:{port}{SUBPATH}"

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            wav_28 = tmp / "short_28s.wav"
            wav_45 = tmp / "long_45s.wav"
            wav_broken = tmp / "broken.wav"
            generate_sine_wav(wav_28, 28.0, freq=440.0)
            generate_sine_wav(wav_45, 45.0, freq=523.25)
            wav_broken.write_bytes(b"not a valid media file")

            with sync_playwright() as p:
                print("[E2E] Launching Chromium...", flush=True)
                browser = p.chromium.launch(headless=True)
                context = browser.new_context(
                    viewport={"width": 375, "height": 812},
                    accept_downloads=True,
                )
                page = context.new_page()

                console_errors = []
                page_errors = []
                bad_responses = []
                page.on(
                    "console",
                    lambda msg: (
                        console_errors.append(msg.text),
                        print(f"[CONSOLE ERROR] {msg.text}", flush=True),
                    )
                    if msg.type == "error"
                    else None,
                )
                page.on(
                    "pageerror",
                    lambda err: (
                        page_errors.append(str(err)),
                        print(f"[PAGE ERROR] {err}", flush=True),
                    ),
                )
                page.on(
                    "response",
                    lambda res: (
                        bad_responses.append((res.status, res.url)),
                        print(f"[HTTP {res.status}] {res.url}", flush=True),
                    )
                    if res.status >= 400
                    else None,
                )

                # 1. Load initial page at 375x812 (Light mode)
                print(f"[E2E] Navigating to {base_url}", flush=True)
                page.goto(base_url, wait_until="networkidle")
                print("[E2E] Checking manifest, icons, and zero Service Worker...", flush=True)
                sw_count = page.evaluate(
                    "async () => (navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0)"
                )
                assert sw_count == 0, f"Expected 0 service workers, got {sw_count}"
                manifest_res = page.request.get(f"{base_url}manifest.webmanifest")
                assert manifest_res.status == 200
                manifest_data = manifest_res.json()
                assert manifest_data["short_name"] == "鈴聲轉檔"
                for icon_rel in ["icons/icon.svg", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png"]:
                    icon_res = page.request.get(f"{base_url}{icon_rel}")
                    assert icon_res.status == 200 and len(icon_res.body()) > 100, f"Bad icon asset: {icon_rel}"

                print("[E2E] Page loaded, checking 375px Light & Dark...", flush=True)
                page.evaluate("() => { localStorage.setItem('arc-theme', 'light'); document.documentElement.setAttribute('data-theme', 'light'); }")
                check_responsive_invariants(page, "375-light-initial")
                page.screenshot(path=str(SCREENSHOT_DIR / "mobile-375-light.png"), full_page=True)

                # Switch to Dark mode and verify at 375x812
                page.click("#theme-toggle")
                assert page.get_attribute("html", "data-theme") == "dark"
                page.wait_for_timeout(250)
                check_responsive_invariants(page, "375-dark-initial")
                page.screenshot(path=str(SCREENSHOT_DIR / "mobile-375-dark.png"), full_page=True)

                # Switch back to Light mode for subsequent tests
                page.click("#theme-toggle")
                assert page.get_attribute("html", "data-theme") == "light"

                # 2. Upload broken.wav -> expect error alert and hidden action card
                print("[E2E] Testing broken.wav upload...", flush=True)
                page.set_input_files("#file-input", str(wav_broken))
                page.wait_for_selector("#file-error:not([hidden])", timeout=20000)
                assert "無法讀取" in page.inner_text("#file-error")
                assert page.is_hidden("#action-card")

                # 3. Upload long_45s.wav -> recovers cleanly and shows locked 30s timeline
                print("[E2E] Testing long_45s.wav upload...", flush=True)
                page.set_input_files("#file-input", str(wav_45))
                page.wait_for_selector("#options-card:not([hidden])", timeout=15000)
                assert page.is_hidden("#file-error")
                assert page.is_visible(".timeline-handle-locked")
                assert page.inner_text("#readout-start") == "00:00:00"
                assert page.inner_text("#readout-end") == "00:00:30"

                # Check responsive layout with loaded media across viewports
                for w, h, label in [
                    (375, 812, "375-loaded"),
                    (390, 844, "390-loaded"),
                    (768, 1024, "768-loaded"),
                    (1280, 800, "1280-loaded"),
                ]:
                    page.set_viewport_size({"width": w, "height": h})
                    check_responsive_invariants(page, label)
                    if w == 768:
                        page.screenshot(path=str(SCREENSHOT_DIR / "tablet-768.png"), full_page=True)

                # 4. Drag locked 30s selection right on desktop viewport
                print("[E2E] Dragging locked 30s selection...", flush=True)
                page.locator(".timeline-track").scroll_into_view_if_needed()
                track_box = page.locator(".timeline-track").bounding_box()
                handle_box = page.locator(".timeline-handle-locked").bounding_box()
                print(f"[E2E] track_box={track_box}, handle_box={handle_box}", flush=True)
                assert track_box and handle_box
                start_x = handle_box["x"] + handle_box["width"] / 2
                center_y = handle_box["y"] + handle_box["height"] / 2
                target_x = start_x + track_box["width"] * 0.25
                page.mouse.move(start_x, center_y)
                page.mouse.down()
                page.mouse.move(target_x, center_y, steps=8)
                page.mouse.up()

                new_start_text = page.inner_text("#readout-start")
                assert new_start_text != "00:00:00", f"Expected dragged start > 0, got {new_start_text}"
                assert page.inner_text("#readout-length") == "30.00 秒"

                # 5. Test audition button
                print("[E2E] Testing audition button...", flush=True)
                page.click("#audition-btn")
                assert "停止試聽" in page.inner_text("#audition-btn")
                page.wait_for_timeout(300)
                page.click("#audition-btn")
                assert "試聽選定鈴聲片段" in page.inner_text("#audition-btn")

                # 6. Transcode with real FFmpeg.wasm to .m4r
                print("[E2E] Transcoding long_45s.wav -> .m4r with FFmpeg.wasm...", flush=True)
                page.click("#convert-btn")
                page.wait_for_selector("#result-panel:not([hidden])", timeout=120000)
                page.wait_for_timeout(250)
                page.screenshot(path=str(SCREENSHOT_DIR / "desktop-1280-loaded.png"), full_page=True)

                with page.expect_download() as dl_info:
                    page.click("#download-link")
                download = dl_info.value
                assert download.suggested_filename == "long_45s.m4r"
                m4r_path = tmp / "downloaded.m4r"
                download.save_as(str(m4r_path))
                assert m4r_path.stat().st_size > 10_000, "Downloaded M4R unexpectedly small"

                m4r_info = probe_media_info(m4r_path)
                assert m4r_info["has_audio"] is True
                assert m4r_info["has_video"] is False
                assert 29.5 <= m4r_info["duration"] <= 30.5, f"Unexpected M4R duration: {m4r_info}"

                # 6b. Verify Web Share API integration (mocked navigator.canShare/share on converted .m4r)
                assert page.is_hidden("#share-btn"), "Expected #share-btn hidden when file sharing unsupported"
                page.evaluate(
                    """() => {
                        window.__sharedCalls = [];
                        Object.defineProperty(navigator, 'canShare', {
                            configurable: true,
                            value: (data) => Boolean(data && data.files && data.files.length === 1),
                        });
                        Object.defineProperty(navigator, 'share', {
                            configurable: true,
                            value: async (data) => {
                                const f = data.files[0];
                                window.__sharedCalls.push({ name: f.name, size: f.size, type: f.type });
                                if (window.__simulateAbort) {
                                    throw new DOMException('User cancelled', 'AbortError');
                                }
                            },
                        });
                    }"""
                )
                # Re-convert quickly (engine already loaded) to confirm #share-btn renders and works at 375px
                page.set_viewport_size({"width": 375, "height": 812})
                page.click("#convert-btn")
                page.wait_for_selector("#share-btn:not([hidden])", timeout=30000)
                check_responsive_invariants(page, "375-with-share-btn")
                page.click("#share-btn")
                shared_calls = page.evaluate("() => window.__sharedCalls")
                assert len(shared_calls) == 1
                assert shared_calls[0]["name"] == "long_45s.m4r"
                assert shared_calls[0]["size"] > 10_000
                assert page.is_hidden("#share-error")

                # AbortError must remain silent
                page.evaluate("() => { window.__simulateAbort = true; }")
                page.click("#share-btn")
                page.wait_for_timeout(100)
                assert page.is_hidden("#share-error")
                page.set_viewport_size({"width": 1280, "height": 800})

                # 7. Upload short_28s.wav -> verify <30s behavior
                print("[E2E] Testing short_28s.wav upload...", flush=True)
                page.set_input_files("#file-input", str(wav_28))
                page.wait_for_selector("#trim-info:not([hidden])", timeout=15000)
                assert "素材不足 30 秒" in page.inner_text("#trim-info")
                assert page.is_hidden("#timeline-container")

                # 8. Uncheck lock-30s -> custom range 5s..15s -> .m4a conversion
                print("[E2E] Testing custom range 5s..15s -> .m4a...", flush=True)
                page.uncheck("#lock-30s")
                page.wait_for_selector("#custom-inputs:not([hidden])")
                page.select_option("#output-format", ".m4a")
                page.fill("#custom-start-input", "5")
                page.dispatch_event("#custom-start-input", "change")
                page.fill("#custom-end-input", "15")
                page.dispatch_event("#custom-end-input", "change")
                assert page.inner_text("#readout-length") == "10.00 秒"

                page.click("#convert-btn")
                page.wait_for_selector("#result-panel:not([hidden])", timeout=120000)
                with page.expect_download() as dl_info2:
                    page.click("#download-link")
                download2 = dl_info2.value
                assert download2.suggested_filename == "short_28s.m4a"
                m4a_path = tmp / "downloaded.m4a"
                download2.save_as(str(m4a_path))
                m4a_info = probe_media_info(m4a_path)
                assert m4a_info["has_audio"] is True
                assert m4a_info["has_video"] is False
                assert 9.5 <= m4a_info["duration"] <= 10.5, f"Unexpected M4A duration: {m4a_info}"

                assert not console_errors, f"Console errors: {console_errors}"
                assert not page_errors, f"Page errors: {page_errors}"
                assert not bad_responses, f"HTTP >=400 responses: {bad_responses}"

                browser.close()
                print(
                    f"E2E PASSED: M4R duration={m4r_info['duration']:.2f}s ({m4r_path.stat().st_size} bytes), "
                    f"M4A duration={m4a_info['duration']:.2f}s ({m4a_path.stat().st_size} bytes), "
                    "0 console/page/HTTP errors, all viewports passed!"
                )
    finally:
        server.shutdown()


if __name__ == "__main__":
    run_e2e()
