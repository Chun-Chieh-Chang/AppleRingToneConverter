# 🎵 Apple Ringtone Converter

這是一個簡單好用的純前端影音轉檔工具，專門設計用來直接在瀏覽器本機將影片或音樂檔案轉換為 iPhone 專用的 **.m4r 鈴聲格式**（或高品質 **.m4a** 音訊），**免上傳、零冷啟動、永不休眠**。

## ✨ 功能特色
- **純前端本機運算 (FFmpeg.wasm)**：檔案無須上傳至遠端伺服器，保護隱私且無後端容器休眠問題；採用單執行緒 WASM 與同源打包，可在 GitHub Pages 穩定運作並支援 iPhone Safari 與 Android Chrome。
- **格式支援廣泛**：支援 MP4, MOV, MKV, AVI, WEBM, MP3, WAV, FLAC, M4A 等多種常見影音格式；瀏覽器無法直接解碼的容器（如 MKV / AVI）會自動由本機引擎產生音訊預覽。
- **即時預覽與片段試聽**：載入即提供原生視訊／音訊播放器，點擊「立即試聽選定鈴聲片段」可直接試聽選取區間並顯示即時進度指針。
- **精準時間軸剪輯**：支援一鍵鎖定 **30 秒**鈴聲區間整段拖曳、方向鍵微調，或切換為自訂起訖雙滑塊與秒數微調。
- **行動體驗與設計規範**：支援 Light / Dark 雙主題切換、加入主畫面專屬圖示（`manifest.webmanifest` + `apple-touch-icon`）、轉檔後一鍵呼叫手機系統分享（Web Share API），並通過 `375px` 行動視口無溢出與 `≥ 44px` 觸控熱區確效。
- **自動化軟體確效**：內建 Node 單元測試與 Playwright 真實瀏覽器 E2E 確效（含真實 `FFmpeg.wasm` 轉檔與多視口 RWD 檢查），並透過 GitHub Actions 自動建置與部署至 GitHub Pages。

---

## 🚀 線上使用 (GitHub Pages 永不休眠)
點擊下方連結即可直接在電腦或手機瀏覽器中開始製作鈴聲：
### [👉 點此開啟線上轉檔工具](https://chun-chieh-chang.github.io/AppleRingToneConverter/)

> **部署說明**：本專案透過 [pages.yml](file:///d:/Self-developed_Apps/G3/AppleRingToneConverter/.github/workflows/pages.yml) 自動執行單元測試、打包靜態產物至 `web/dist/` 並發布至 GitHub Pages。

---

## 💻 本地開發與驗證
### 需求環境
- **Node.js 20+**
- （執行 E2E 瀏覽器確效時需）**Python 3.10+**、**Playwright** 與系統 **FFmpeg**

### 常用指令
```bash
# 1. 安裝前端依賴
npm --prefix web install

# 2. 執行純邏輯單元測試
npm --prefix web test

# 3. 建置靜態產物至 web/dist/
npm --prefix web run build

# 4. 執行真實瀏覽器 E2E + RWD 多視口確效（需先完成 build）
python web/tests/e2e_playwright.py
```

---

## 🛠️ 專案結構 (MECE Principle & SSOT)
- `web/`：純前端靜態應用主體
  - `src/`：
    - `index.html`、`styles.css`、`app.js`：響應式介面與狀態控制（Light / Dark Color Master Palette）
    - `time-utils.js`：SSOT 時間格式化、30 秒視窗邊界、FFmpeg 參數建置與 Web Share 偵測純邏輯
    - `timeline.js`：觸控與鍵盤雙支援時間軸元件
    - `ffmpeg-service.js`：單例懶載入 `FFmpeg.wasm` 與虛擬檔案系統記憶體釋放封裝
    - `manifest.webmanifest`、`icons/`：主畫面安裝資訊與各尺寸應用圖示
  - `build.mjs`：靜態產物建置與完整性檢查腳本
  - `tests/`：`time-utils.test.mjs`（Node 單元測試）與 `e2e_playwright.py`（真實瀏覽器 E2E + FFmpeg 確效）
- `docs/`：系統架構規範 (`ARCHITECTURE.md`) 與使用者操作指南 (`USER_GUIDE.md`)
- `wiki/`：專案知識庫與治理標準 (`HOME.md`)
- `.github/workflows/pages.yml`：GitHub Actions 自動測試與 GitHub Pages 部署工作流

---

## 🧰 技術棧
- **網頁前端**：Vanilla ES Modules, CSS Design Tokens
- **本機轉檔引擎**：FFmpeg.wasm (`@ffmpeg/ffmpeg`, `@ffmpeg/core` 單執行緒版)
- **品質確效與部署**：Node Test Runner, Playwright, GitHub Actions, GitHub Pages
