# 系統架構設計規範 (System Architecture & SSOT)

本文檔定義 **Apple Ringtone Converter** 的核心軟體架構、設計原則與模組邊界。

---

## 🏛️ 1. 設計原則 (Design Principles)

- **SSOT (Single Source of Truth，單一事實來源)**：
  - 所有通用業務邏輯（時間格式化 `formatSeconds` / `formatTrimTime`、30 秒鎖定視窗 `computeLockedWindow`、範圍檢核 `validateTrimRange`、FFmpeg 參數建置 `buildFfmpegArgs`、檔名淨化 `sanitizeDownloadName` 與 Web Share 偵測 `canShareAudioFile`）統一集中於 `web/src/time-utils.js`。
  - 介面表現層 (`app.js`、`timeline.js`)、轉檔封裝層 (`ffmpeg-service.js`) 與單元測試 (`web/tests/time-utils.test.mjs`) 統一自 `time-utils.js` 匯入，消除邏輯漂移。
- **MECE (Mutually Exclusive, Collectively Exhaustive，相互獨立、完全窮盡)**：
  - 純邏輯層 (`time-utils.js`)、瀏覽器轉檔封裝層 (`ffmpeg-service.js`)、互動元件層 (`timeline.js`) 與頁面編排層 (`app.js`) 邊界清楚，各司其職。
  - 專案採單一純前端靜態架構，不再混雜過期桌面版或後端託管腳本。
- **零休眠與本機隱私架構 (Zero-Sleep Client-Side WASM)**：
  - 採用單執行緒 `@ffmpeg/ffmpeg` + `@ffmpeg/core` (v0.12)，於 `web/build.mjs` 將 ESM Worker、Core JS 與 WASM 同源打包至 `web/dist/vendor/`，不依賴 `SharedArrayBuffer` 或 COOP/COEP Header，可於 GitHub Pages 子路徑 (`/AppleRingToneConverter/`) 穩定執行。
  - 所有媒體讀取、片段預覽與轉檔皆於瀏覽器記憶體完成，`finally` 區塊強制清理虛擬檔案系統 (`deleteFile`) 並以 `URL.revokeObjectURL` 釋放舊有 Blob URL。

---

## 🧩 2. 模組邊界與架構分層

```mermaid
graph TD
    subgraph UI_Layer [表現與互動層 (Presentation & Interaction)]
        HTML[index.html + styles.css<br/>Light/Dark 響應式介面與 Manifest]
        App[app.js<br/>狀態編排與 Web Share API]
        Timeline[timeline.js<br/>30s 鎖定與自訂雙滑塊時間軸]
    end

    subgraph Core_Layer [純邏輯單一真相層 (SSOT Core Logic)]
        TimeUtils[time-utils.js<br/>時間計算、檢核與 FFmpeg 參數]
    end

    subgraph Engine_Layer [瀏覽器引擎層 (Browser & WASM Engine)]
        FFmpegSvc[ffmpeg-service.js<br/>懶載入、並發鎖與虛擬 FS 清理]
        FFmpegWasm[FFmpeg.wasm 單執行緒<br/>256k AAC / ipod 編碼]
        MediaAPI[HTML5 Video/Audio 原生解碼]
    end

    subgraph Quality_Layer [品質確效與部署層 (QA & CI/CD)]
        UnitTests[time-utils.test.mjs<br/>Node 單元測試]
        E2ETests[e2e_playwright.py<br/>Playwright E2E + RWD 多視口確效]
        PagesCI[.github/workflows/pages.yml<br/>GitHub Pages 自動部署]
    end

    HTML --> App
    App --> Timeline
    App --> TimeUtils
    App --> FFmpegSvc
    App --> MediaAPI
    Timeline --> TimeUtils
    FFmpegSvc --> TimeUtils
    FFmpegSvc --> FFmpegWasm
    UnitTests --> TimeUtils
    E2ETests --> HTML
    PagesCI --> UnitTests
```

---

## 🔄 3. 媒體預覽、試聽與轉檔管線

1. **媒體探測與預覽**：
   - 優先透過原生 HTML5 `<video>` / `<audio>` `loadedmetadata` 快速取得媒體長度與播放預覽（零 WASM 啟動延遲）。
   - 若瀏覽器無法原生解碼特定容器（如 `.mkv`、`.avi`），自動降級啟動 `probeAndExtractPreview` 由本機 `FFmpeg.wasm` 解析串流資訊並產出相容 MP3 預覽。
   - 若檔案無有效音軌或長度 `<= 0`，立即顯示明確錯誤提示並鎖定轉檔動作，支援直接重選有效檔案恢復。
2. **區間試聽 (`startAudition`)**：
   - 直接定位原生播放器 `currentTime` 至起點並於 `timeupdate` 即時更新時間軸綠色進度指針，抵達終點自動暫停；拖動 30 秒選取框時可即時無縫銜接試聽新區間。
3. **本機轉檔 (`convertMedia`)**：
   - 使用 `-ss <start> -i <input> -t <duration> -vn -c:a aac -b:a 256k -f ipod` 生成標準 `.m4r` / `.m4a` 音訊 Blob，並供下載、成品試聽及行動端 Web Share API 分享。

---

## 🛡️ 4. 軟體確效與持續部署體系 (QA & CI/CD)

- **單元測試 (`web/tests/time-utils.test.mjs`)**：驗證時間格式、30 秒邊界視窗 (`0.75s` / `28s` / `30s` / `30.9s` / `60s`)、無效範圍攔截、FFmpeg 參數生成、檔名淨化與 Web Share 偵測。
- **真實瀏覽器 E2E (`web/tests/e2e_playwright.py`)**：
  - 於 `/AppleRingToneConverter/` 子路徑模擬 GitHub Pages 環境執行完整流程。
  - 檢核 `375×812`（Light/Dark）、`390×844`、`768×1024`、`1280×800` 無水平溢出、字體 `≥ 14px`、控制項熱區 `≥ 44×44px`、0 個 console/page/HTTP 錯誤及 0 個 Service Worker 註冊。
  - 實測真實 `FFmpeg.wasm` 產出的 `.m4r`（`30.00s`）與自訂區間 `.m4a`（`10.00s`），並透過系統 `ffmpeg` 探測確認音軌與時長正確。
- **持續部署 (`.github/workflows/pages.yml`)**：於 `main` 分支 push / PR 自動執行 `npm ci` → `npm test` → `npm run build` 並部署至 GitHub Pages。
