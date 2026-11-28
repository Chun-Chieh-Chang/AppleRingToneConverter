# Apple Ringtone Converter 專案知識庫 (Wiki)

歡迎來到 **Apple Ringtone Converter** 專案知識庫與治理標準中心。

---

## 📌 專案總覽
本專案提供零伺服器依賴、免上傳、永不休眠的純前端 iPhone 鈴聲製作方案：
- **線上純前端網頁版 (`web/`)**：採用 Vanilla ES Modules 與單執行緒 `FFmpeg.wasm` 打造，透過 GitHub Pages 部署，支援電腦與手機瀏覽器（含 iPhone Safari 主畫面圖示與 Web Share 分享）。
- **核心邏輯與轉檔層**：`web/src/time-utils.js` 集中維護時間解析與 FFmpeg 參數規則（SSOT），`web/src/ffmpeg-service.js` 負責瀏覽器記憶體內 256k AAC (`.m4r` / `.m4a`) 轉檔與資源清理。

---

## 🧭 治理標準與開發流程 (PDCA SOP)

所有開發與功能修訂均須嚴格遵守 **Plan -> Do -> Check -> Act** 閉環機制：
1. **Plan (計畫與診斷)**：
   - YAGNI 審查與第一性原理分析。
   - 識別潛在代碼脆弱點與 UI 違和處。
2. **Do (外科手術式精準實作)**：
   - 最小變更量，杜絕過度工程。
   - 貫徹 SSOT (單一事實來源) 與 MECE 原則。
3. **Check (強制確效檢核)**：
   - 執行 `npm --prefix web test`、`npm --prefix web run build` 與 `python web/tests/e2e_playwright.py`，全數通過方可認定完成。
   - 檢查 Console 與行動端視口（375px/390px/768px）無任何紅色報錯或水平溢出。
4. **Act (審查、回滾預防與日誌)**：
   - 於 `DEV_LOG.md` 完整記載需求、RCA (根因分析) 與 CAPA (矯正預防措施)。
   - 獲得使用者明確許可後執行 Git Push。

---

## 🔗 相關文檔索引
- [系統架構與 SSOT 規範 (docs/ARCHITECTURE.md)](file:///d:/Self-developed_Apps/G3/AppleRingToneConverter/docs/ARCHITECTURE.md)
- [使用者操作指南 (docs/USER_GUIDE.md)](file:///d:/Self-developed_Apps/G3/AppleRingToneConverter/docs/USER_GUIDE.md)
- [開發維護日誌 (DEV_LOG.md)](file:///d:/Self-developed_Apps/G3/AppleRingToneConverter/DEV_LOG.md)
