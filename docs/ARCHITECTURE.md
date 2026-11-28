# 系統架構設計規範 (System Architecture & SSOT)

本文檔定義 **Apple Ringtone Converter** 的核心軟體架構、設計原則與模組邊界。

---

## 🏛️ 1. 設計原則 (Design Principles)

- **SSOT (Single Source of Truth，單一事實來源)**：
  - Python 端通用時間邏輯集中於 `core/utils.py`；桌面端 (`main.py`)、舊版網頁備援 (`streamlit_app.py`) 與測試套件 (`tests/test_validation.py`) 統一自 `core.utils` 匯入。
  - 純前端網頁版時間與轉檔參數邏輯集中於 `web/src/time-utils.js`，與瀏覽器 DOM 表現層 (`app.js`, `timeline.js`) 完全分離，供 Node 單元測試直接確效。
- **MECE (Mutually Exclusive, Collectively Exhaustive，相互獨立、完全窮盡)**：
  - 核心轉換引擎與 UI 表現層完全分離；線上純前端靜態版 (`web/`) 與本機 Python 桌面版 (`main.py`) 各自獨立運作。
  - GitHub Actions 明確拆分為兩條獨立管線：`.github/workflows/main.yml` 負責 Python 確效，`.github/workflows/pages.yml` 負責純前端單元測試、打包與 GitHub Pages 部署。
- **零休眠與本機隱私架構 (Zero-Sleep Client-Side WASM)**：
  - 線上網頁版使用單執行緒 `@ffmpeg/ffmpeg` + `@ffmpeg/core` (v0.12)，全部 WASM/Worker 資源同源打包於 `web/dist/vendor/`，不依賴 `SharedArrayBuffer` 或 COOP/COEP Header，可穩定部署於 GitHub Pages 子路徑並永不休眠。
- **防禦性降級 (Defensive Graceful Degradation)**：
  - 桌面端對 OpenCV 與 winsound 進行條件式匯入；若環境缺乏視訊解碼庫，系統自動切換至純音訊預覽，絕不崩潰。

---

## 🧩 2. 模組邊界與架構分層

```mermaid
graph TD
    subgraph UI_Layer [表現層 (Presentation Layer)]
        WebStatic[web/src/<br/>純前端 GitHub Pages 介面]
        Desktop[main.py<br/>Tkinter 桌面版介面]
        WebLegacy[streamlit_app.py<br/>舊版 Streamlit 備援]
    end

    subgraph Core_Layer [核心業務層 (Core Logic)]
        WebUtils[web/src/time-utils.js<br/>前端時間與 FFmpeg 參數 SSOT]
        Utils[core/utils.py<br/>Python 時間解析與轉換 SSOT]
        Converter[core/converter.py<br/>AudioConverter 轉檔引擎]
    end

    subgraph Engine_Layer [底層處理層 (Engines & Hardware)]
        FFmpegWasm[FFmpeg.wasm 單執行緒<br/>瀏覽器本機轉檔]
        FFmpeg[原生 FFmpeg / FFprobe]
        CV2[OpenCV / PIL 影格渲染]
        AudioAPI[HTML5 Audio / winsound]
    end

    subgraph Quality_Layer [品質確效與部署層 (QA & CI/CD)]
        WebTests[web/tests/<br/>Node 單元測試 + Playwright E2E]
        Tests[tests/<br/>pytest 確效套件]
        PagesCI[.github/workflows/pages.yml<br/>GitHub Pages 自動部署]
        MainCI[.github/workflows/main.yml<br/>Python CI]
    end

    WebStatic --> WebUtils
    WebStatic --> FFmpegWasm
    WebStatic --> AudioAPI
    WebLegacy --> Utils
    WebLegacy --> Converter
    Desktop --> Utils
    Desktop --> Converter
    Converter --> FFmpeg
    Desktop --> CV2
    Desktop --> AudioAPI
    WebTests --> WebStatic
    WebTests --> WebUtils
    PagesCI --> WebTests
    Tests --> Utils
    Tests --> Converter
    MainCI --> Tests
```

---

## 🔄 3. 即時預覽與試聽管線 (Preview Pipeline)

1. **媒體探測 (`get_media_info`)**：
   - 透過 FFprobe/FFmpeg 提取總時長 (`duration`) 與流類型 (`has_video`, `has_audio`)。
2. **視訊畫面影格預覽**：
   - **桌面端**：使用 OpenCV 讀取目標秒數影格，經 Pillow 保持長寬比等比縮放，實時投射至 Tkinter 畫布。拖曳滑桿時毫秒級跳轉。
   - **網頁端**：使用 Streamlit `st.video` 原生視訊解碼播放。
3. **無損片段試聽 (`extract_preview_audio`)**：
   - 依據使用者指定的起訖時間，以極速參數裁切 30 秒輕量試聽檔（WAV/MP3）。
   - 桌面端調用 Windows 異步 API `winsound.PlaySound`，不阻塞主 UI 執行緒。

---

## 🛡️ 4. 軟體確效體系 (Validation Architecture)

- **自動確效腳本**：`tests/test_validation.py`
  - 時間解析跨模組物件一致性驗證。
  - 正弦波音訊探測、試聽截取與 M4R 鈴聲規格編碼確效。
  - 測試視訊串流解析與預覽截取確效。
- **持續整合 (CI/CD)**：
  - 於 `.github/workflows/main.yml` 中執行 Ubuntu 環境依賴安裝、靜態語法檢查與完整 pytest 確效。
