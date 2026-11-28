# Development Log - Apple Ringtone Converter

## [2026-11-28] 全面 MECE 瘦身清理：移除過期 Streamlit 與桌面版，純化為 GitHub Pages 專案

### 任務描述
使用者確認僅保留「純前端 GitHub Pages 網頁版 (`web/`)」，要求徹底清除無效與過期的程式碼、舊版平台設定與快取殘留檔案，並同步更新文件。

### 根因分析 (RCA)
- 專案歷經 Streamlit 雲端版、Tkinter 桌面打包版到現今純前端 `FFmpeg.wasm` + GitHub Pages 版，倉庫中仍遺留大量舊階段檔案（`streamlit_app.py`、`locked_timeline.py`、`main.py`、`core/`、`tests/`、`build_portable.py`、`run_app.bat`、`packages.txt`、`requirements.txt`、`.streamlit/`、`.github/workflows/main.yml`）。
- 另有 `.devcontainer/devcontainer.json` 與 `__pycache__/converter.cpython-314.pyc` 曾被誤提交至 Git 追蹤，以及本機殘留的 `AppleRingtoneConverter.spec`、`dist/`、`.pytest_cache/` 與根目錄 `__pycache__/`。
- `web/tests/e2e_playwright.py` 原本透過 `sys.path` 匯入 `core.converter.AudioConverter`，存在跨架構耦合。

### 矯正與預防措施 (CAPA)
1. **解除 E2E 對 Python `core/` 的耦合**：將 `web/tests/e2e_playwright.py` 改為內建獨立 `probe_media_info()`（直接呼叫系統 `ffmpeg` 探測產出 `.m4r` / `.m4a`），並移除 `web/src/app.js` 大檔提醒中對已刪除桌面版的過期文字。
2. **MECE 清理過期檔案與追蹤快取**：移除 `.devcontainer/`、`.github/workflows/main.yml`、`.streamlit/`、`core/`、`tests/`、`build_portable.py`、`locked_timeline.py`、`main.py`、`packages.txt`、`requirements.txt`、`run_app.bat`、`streamlit_app.py`、`__pycache__/`、`AppleRingtoneConverter.spec`、`dist/`、`.pytest_cache/`，並精簡 `.gitignore`。
3. **文件 100% 同步**：重寫並對齊 `README.md`、`docs/ARCHITECTURE.md`、`docs/USER_GUIDE.md`、`wiki/HOME.md`，移除所有已刪除元件說明。

### 驗證結果
- `npm --prefix web test`：7/7 通過。
- `npm --prefix web run build`：16 項靜態產物驗證通過。
- `python -u web/tests/e2e_playwright.py`（無 `core/` 目錄環境下執行）：真實 `FFmpeg.wasm` `.m4r` (`30.00s`) 與 `.m4a` (`10.00s`) 產出探測通過、0 console/page/HTTP 錯誤、全視口 RWD 通過。

## [2026-11-28] 輕量手機升級：主畫面圖示 (Manifest + Touch Icon) 與 Web Share API 檔案分享

### 任務描述
在實體 iPhone Safari 驗證線上純前端版運作正常後，補上零 Service Worker 快取風險的兩項輕量手機體驗升級：
1. `manifest.webmanifest`、`apple-touch-icon.png` (180×180)、`icon-192.png`、`icon-512.png` 與 `icon.svg`，支援 iOS Safari「加入主畫面」專屬圖示。
2. 轉檔完成後的「📤 分享 / 傳送到檔案或 GarageBand」按鈕（`navigator.share({ files })`），自動偵測支援度並處理使用者取消 (`AbortError`)。

### 驗證結果
- `npm --prefix web test`：7/7 通過（含 `canShareAudioFile` 與 `isShareAbortError` 單元測試）。
- `npm --prefix web run build`：16 項靜態產物（含 `manifest.webmanifest` 與全部圖示檔）驗證通過。
- `web/tests/e2e_playwright.py`：確認 0 個 Service Worker 註冊、Manifest 與 PNG/SVG 圖示 HTTP 200 載入、375px 下含分享鈕無溢出且熱區 ≥ 44px、點擊分享正常傳遞 `.m4r` File 與忽略 `AbortError`。
- `python -m pytest tests`：11/11 通過。

## [2026-11-28] 根治線上版工具休眠：純前端 FFmpeg.wasm + GitHub Pages 架構

### 任務描述
使用者回報線上工具開啟時經常出現 Streamlit Community Cloud `Zzzz - This app has gone to sleep due to inactivity` 休眠畫面，影響即時使用體驗。

### 根因分析 (RCA)
- 原線上版託管於 **Streamlit Community Cloud 免費方案**，長時間無 WebSocket 活躍連線即會將容器休眠，且必須由人工點擊頁面按鈕喚醒；單純 HTTP ping 無法保活，GitHub Actions 排程喚醒亦受限於 60 天無 commit 自動停用及容器偶發重啟，屬治標不治本。
- 從第一性原理出發，此工具處理的音檔與短片大多在 50–100 MB 內，核心運算完全不需伺服器或資料庫，改為瀏覽器本機執行的純靜態網頁部署於 **GitHub Pages** 才能從根本達成「100% 永不休眠、免上傳、零冷啟動」。

### 矯正與預防措施 (CAPA)
1. **建立純前端靜態應用 (`web/`)**：
   - 採用 Vanilla ES Modules + 單執行緒 `@ffmpeg/ffmpeg` / `@ffmpeg/core` (`0.12.10`)，將 Worker、Core JS 與 WASM 同源打包至 `web/dist/vendor/`，不依賴 `SharedArrayBuffer` 或 COOP/COEP Header，可在 GitHub Pages 子路徑 (`/AppleRingToneConverter/`) 穩定運作。
   - 實作 `web/src/time-utils.js` (SSOT 時間計算與 FFmpeg 參數生成)、`web/src/ffmpeg-service.js` (懶載入、並發鎖與虛擬 FS `finally` 釋放防洩漏)、`web/src/timeline.js` (30 秒鎖定區間拖曳 + 自訂雙滑塊 + 鍵盤方向鍵支援 + 試聽進度指針)。
   - 遵循色彩大師規範 (Light/Dark 雙模式切換)、4px 網格、全介面字體 ≥ 14px、互動控制項熱區 ≥ 44×44px，並支援不支援原生解碼容器 (MKV/AVI) 的本機 FFmpeg 預覽降級及 >150 MB 提醒。
2. **建立自動化建置與 GitHub Pages 部署管線 (`.github/workflows/pages.yml`)**：
   - 於 `main` 分支 push / PR 自動執行 `npm ci` -> `npm test` -> `npm run build` 並部署至 GitHub Pages。
   - 保留 `main.py` 桌面版與既有 `streamlit_app.py`、`tests/` 套件，維持 MECE 分離與零回歸。
3. **文件同步**：更新 `README.md`、`docs/ARCHITECTURE.md`、`docs/USER_GUIDE.md`、`wiki/HOME.md` 與 `.gitignore`。

### 失敗紀錄與修復過程
- **Playwright 拖曳座標初測未觸發移動**：首輪 E2E 在 1280×800 視口直接取 `.timeline-handle-locked` 的 `bounding_box()` 並拖曳時，因時間軸位於頁面捲動折線下方導致滑鼠事件未命中元素；於測試腳本補上 `scroll_into_view_if_needed()` 後成功驗證拖曳移動。
- **CSS 轉場擷取時間差**：首輪截圖在點擊主題切換或轉檔完成瞬間立即截取，導致 `.dropzone` / `.btn-icon` / `.progress-fill` 處於 180ms transition 中途狀態；調整截圖前等待 250ms 確認穩態顯示完全正確。

### 驗證結果
- **JS 單元測試 (`npm --prefix web test`)**：6/6 通過（涵蓋 `0.75s` / `28s` / `30s` / `30.9s` / `60s` 鎖定邊界、無效輸入拋錯、FFmpeg 參數建置與檔名淨化）。
- **靜態建置 (`npm --prefix web run build`)**：成功產出 `web/dist/` 共 11 項必要檔案（含 `vendor/ffmpeg` 與 `vendor/ffmpeg-core/ffmpeg-core.wasm`）並通過存在性與非空檢查。
- **Playwright 真實瀏覽器 E2E (`web/tests/e2e_playwright.py`)**：於 `/AppleRingToneConverter/` 子路徑模擬真實 GitHub Pages 環境執行通過：
  - 375×812 (Light/Dark)、390×844、768×1024、1280×800 全視口零水平溢出、所有可見文字 ≥ 14px、所有可見控制項 ≥ 44×44px、0 個 console/page/HTTP 錯誤。
  - `broken.wav` 錯誤攔截與恢復正常；`long_45s.wav` 鎖定 30 秒拖曳 + 試聽 + 實際 `FFmpeg.wasm` 轉檔下載 `.m4r`，經本機 `AudioConverter` 探測確效為 `30.00s` 純音訊 (`103,847 bytes`)。
  - `short_28s.wav` 小於 30 秒提示與自訂區間 `5s–15s` 轉 `.m4a` 下載，經本機 `AudioConverter` 探測確效為 `10.00s` 純音訊 (`31,584 bytes`)。
- **Python 既有回歸確效 (`python -m pytest tests`)**：11/11 全數通過。

## 網頁版剪輯與手機版發布驗收

- CI 執行 `python -m pytest tests`，覆蓋 0.75、28、30、30.9、31 秒素材、切換剪輯模式、同名換檔及無效檔案。
- 發布後用 iPhone Safari 分別以淺色和深色主題開啟，確認頁面文字可讀、沒有橫向溢出，且託管平台的浮動控制項未遮住操作按鈕。
- 上傳約 28 秒 MP3，保持 30 秒鎖定，確認提示保留完整長度。播放試聽，再下載 M4R 並確認片段長度。換用 31 秒素材，確認可調整起點並下載 30 秒片段。

## [2026-03-21] Fixed 30s Clipping Feature

### 任務描述
設定起點或終點的時間，固定擷取 30 秒。

### 失敗嘗試 & 錯誤原因
- **同步邏輯初版**：最初未考慮到 `st.session_state` 在 `on_change` 回調中的行為。若僅在回調中修改變數而未更新 `st.session_state` 中的鍵值，頁面重新渲染時會被舊值覆蓋，導致輸入不穩定。
- **解析邏輯**：最初僅支援 `HH:MM:SS` 格式，若使用者輸入 `90` 或 `01:30` 會引發錯誤。

### 最終矯正措施 & 優化
- **Session State 管理**：引入 `st.session_state` 來持久化起點與終點時間，並透過 `on_change` 回調與 `st.text_input` 的 `key` 機制實現雙向同步。
- **強健的解析邏輯**：新增 `parse_seconds` 函數，支援 `SS`, `MM:SS`, `HH:MM:SS` 多種輸入格式，並自動補齊。
- **Snap-to-30s**：在「固定 30 秒」切換開關加入回調，確保開啟時立即基於起點同步終點。

### 驗證結果
- 通過單元測試腳本 `tmp_test_time.py` 驗證起點/終點同步邏輯，並確認負數時間防禦（自動設為 00:00:00）。

## [2026-10-04] 即時預覽與播放畫面 (Real-time Visual & Auditory Preview)

### 任務描述
新增即時可預覽與播放的畫面，同時支援 Streamlit 網頁版 與 Tkinter 桌面版。若是影片則呈現畫面影像預覽/播放，若是音訊則呈現音訊播放/波形體驗，並提供視覺化時間滑桿與 30 秒片段試聽，方便使用者直觀決定起訖剪輯位置。

### 根因與架構考量 (RCA & Architecture)
- 原先使用者僅能以字串輸入時間 (`HH:MM:SS`)，無法直觀感受畫面關鍵影格或音樂副歌時間點。
- 平台解碼差異：瀏覽器原生無法解碼 MKV/AVI 等格式，需在伺服器端做好相容性處理；桌面版 Tkinter 原生缺乏音訊視訊播放控制項，需藉助 OpenCV 與 Windows 原生/輕量音訊處理模組達成零外部複雜依賴的即時畫面渲染與片段試聽。

### 矯正與預防措施 (CAPA)
- `core/converter.py`：新增 `get_media_info` 解析媒體總長度與串流類型 (Video/Audio)；新增 `extract_preview_audio` 支援快速生成輕量試聽檔。
- `streamlit_app.py`：提供原生媒體播放器 (Video/Audio)、整合直觀時間範圍滑桿與「🎧 試聽選定鈴聲片段」功能。
- `main.py`：使用 OpenCV + Pillow 即時抓取對應秒數的視訊畫面影格呈現在介面中，並透過時間軸拉桿連動更新影格；加入音訊片段試聽播放控制。

### 驗證結果
- 建立軟體確效測試套件 `tests/test_validation.py`，涵蓋音訊媒體解析、視訊媒體解析、30秒區間試聽生成、M4R鈴聲編碼輸出、邊界時間格式轉換等，3 項確效測試 100% 通過。
- 整合 GitHub Actions 雲端 CI/CD 自動化確效流程。

## [2026-10-04] 全面盤點、SSOT 重構、文件同步與可攜式打包 (Refactor & Packaging)

### 任務描述
依據 `project-refactor-cleanup` SOP，執行全專案盤點與死碼清理、建立 SSOT 共用模組、全面同步架構與指引文件（對齊 `docs/`、`wiki/`）、建立自動化打包腳本並生成可攜式獨立免安裝執行檔。

### 根因分析 (RCA)
- **程式碼重複**：原先 `streamlit_app.py` 與 `main.py` 各自維護一份 `format_seconds` 與 `parse_seconds`，缺乏單一事實來源 (SSOT)，日後若調整解析規範易引發邏輯不一致與回歸缺陷。
- **無效設定檔殘留**：存在未配置、未引用的 `.github/workflows/jules.yml`，破壞 MECE 原則與 CI/CD 純潔性。
- **文件與打包缺失**：缺乏系統架構與使用者指引專門文檔；桌面版缺乏一鍵獨立打包機制。

### 矯正與預防措施 (CAPA)
1. **SSOT 重構**：建立 `core/utils.py` 作為時間解析與格式化唯一真相來源，全面重構 `main.py`、`streamlit_app.py` 與測試套件，消除死碼與重複實作。
2. **MECE 清理**：移除失效的工作流腳本 `jules.yml`，更新 `.gitignore` 排除打包與測試快取產物（`.pytest_cache/`, `build/`, `dist/`）。
3. **文件全面對齊**：建立 `docs/ARCHITECTURE.md`、`docs/USER_GUIDE.md`、`wiki/HOME.md`，同步更新 `README.md`，實現文檔與程式碼 100% 對齊。
4. **可攜式獨立免安裝打包**：編寫 `build_portable.py`，以 PyInstaller 將桌面版及所有依賴打包為獨立二進位檔 `dist/AppleRingtoneConverter.exe`。
5. **基準點確效**：執行全量軟體確效測試，確保 100% 通過後建立 Git Commit 基準點。



