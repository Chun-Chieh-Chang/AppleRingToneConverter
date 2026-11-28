# 🎵 Apple Audio Converter (Video to Ringtone)

這是一個簡單好用的音訊轉檔工具，專門設計用來將網路影片或音樂檔案轉換為 iPhone 專用的 **.m4r 鈴聲格式**。

## ✨ 功能特色
- **格式支援廣泛**：支援 MP4, MKV, AVI, MOV, WEBM, MP3, FLAC, WAV 等多種常見影音格式。
- **直觀視覺與聽覺即時預覽**：
  - 視訊畫面即時預覽（拖動時間軸滑桿時即時同步影格畫面）。
  - 音訊播放器與即時 30 秒片段試聽（免轉檔直接先聽副歌）。
- **智慧轉檔**：
  - 支援**無損複製 (Direct Stream Copy)**：若來源音訊已是 AAC，則不重新編碼。
  - 支援**高品質重編碼**：自動轉換為 256k AAC。
- **精準時間軸剪輯**：直觀滑桿調節起訖點，支援 30 秒一鍵鎖定規格。
- **多端支援**：
  - **線上純前端網頁版 (`web/`, GitHub Pages)**：採用瀏覽器端 `FFmpeg.wasm`，**免上傳、零伺服器冷啟動、永不休眠**。
  - **桌面視窗版 (`main.py`, Tkinter + OpenCV)**：支援大容量檔案與影格即時同步預覽。
  - **舊版雲端介面 (`streamlit_app.py`)**：保留為相容備援。
- **自動化軟體確效**：內建 Node 單元測試、Playwright 真實瀏覽器 E2E 與 Python `pytest` 確效套件，並整合 GitHub Actions CI/CD 與 GitHub Pages 自動部署防線。


---

## 🚀 線上使用 (Web Version - GitHub Pages 永不休眠)
點擊下方連結即可直接在瀏覽器中於本機完成轉檔（檔案無需上傳至伺服器）：
### [👉 點此開啟線上轉檔工具](https://chun-chieh-chang.github.io/AppleRingToneConverter/)

> **部署說明**：本專案透過 `.github/workflows/pages.yml` 將 `web/` 建置並自動部署至 **GitHub Pages**，無後端容器休眠問題；`streamlit_app.py` 保留作為舊版雲端相容備援。

---

## 💻 本地安裝 (Desktop Version)
### 安裝步驟
1. 複製此專案：
   ```bash
   git clone https://github.com/Chun-Chieh-Chang/AppleRingToneConverter.git
   ```
2. 安裝套件：
   ```bash
   pip install -r requirements.txt
   ```
3. 確保電腦已安裝 **FFmpeg** (或將 `ffmpeg.exe` 放入專案的 `bin` 資料夾)。
### 執行方式
- **選項 A：可攜式獨立免安裝版 (推薦)**
  - 進入 `dist/` 資料夾雙擊執行 `AppleRingtoneConverter.exe`，免裝 Python 環境即可使用。
  - 開發者亦可執行 `python build_portable.py` 隨時重新打包最新版本。
- **選項 B：原始碼執行**
  - 點擊 `run_app.bat` 或在終端機輸入 `python main.py`。

---

## 🛠️ 專案結構 (MECE Principle & SSOT)
- `web/`: **線上純前端靜態版 (GitHub Pages 主力版)**
  - `src/`: Vanilla ES Modules UI (`index.html`, `styles.css`, `app.js`, `timeline.js`, `time-utils.js`, `ffmpeg-service.js`)，支援 Light/Dark 主題、30 秒拖曳區間與本機 `FFmpeg.wasm` 編碼
  - `build.mjs`: 靜態產物打包腳本，輸出至 `web/dist/`
  - `tests/`: Node 單元測試 (`time-utils.test.mjs`) 與 Playwright 真實瀏覽器 E2E 確效 (`e2e_playwright.py`)
- `core/`:
  - `converter.py`: 核心影音轉檔引擎 (FFmpeg / FFprobe 封裝)
  - `utils.py`: SSOT 時間解析與格式化唯一真相來源
- `main.py`: 桌面版 Tkinter 介面 (具備 OpenCV 影格即時同步與 winsound 試聽)
- `streamlit_app.py` / `locked_timeline.py`: 舊版 Streamlit 網頁介面（保留備援）
- `tests/`: Python 軟體自動確效套件 (`test_validation.py`, `test_streamlit_app.py`)
- `docs/`: 系統架構規範 (`ARCHITECTURE.md`) 與使用者指南 (`USER_GUIDE.md`)
- `wiki/`: 專案知識庫與治理標準 (`HOME.md`)
- `build_portable.py`: 一鍵打包可攜式二進位執行檔腳本
- `run_app.bat`: Windows 快速啟動腳本
- `.github/workflows/`: `main.yml` (Python CI) 與 `pages.yml` (GitHub Pages 建置與部署)


---

## 🛠️ 技術棧
- **線上網頁前端**: Vanilla ES Modules, CSS Design Tokens, FFmpeg.wasm (`@ffmpeg/ffmpeg` / `@ffmpeg/core`)
- **核心與桌面處理**: Python, FFmpeg, Tkinter, OpenCV
- **舊版網頁備援**: Streamlit
- **自動化與託管**: GitHub Actions, GitHub Pages, Playwright, pytest
