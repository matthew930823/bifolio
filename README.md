<div align="center">

# Bifolio

**原排版雙語學術論文閱讀器 · Layout-Preserving Bilingual Academic Paper Reader**

左右並排對照閱讀，左側呈現高解析原版 PDF，右側原位精排譯文——完整保留雙欄版面、圖表、數據表格與數學公式。<br/>
免設定開箱即譯，同時支援 BYOK AI 學術精譯（Gemini / OpenAI / DeepSeek / Claude / 本地 Ollama）。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)](https://www.typescriptlang.org/)
[![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18)](./tests)

</div>

---

## ✨ 實機介面預覽 (Screenshots)

### 原排版雙語對照（保留雙欄、標題、作者欄、腳註與垂直 arXiv 浮水印）
![Original Layout Side-by-Side Page 1](./docs/screenshots/reader-layout-page1.png)

### 圖表與雙欄保護（Figure 1 原圖零破壞，圖說與下方雙欄正文精準對齊）
![Figure and Two-Column Layout Preservation](./docs/screenshots/reader-layout-figure.png)

### 深夜專注模式（無縫反相濾鏡，譯文與深墨紙面零色差融合）
![Dark Ink Seamless Reading Mode](./docs/screenshots/reader-dark.png)

### 純淨精排模式與極簡書架首頁
<details>
<summary>點擊展開查看「純淨精排模式」與「首頁書架」截圖</summary>

![Reflow Clean Reading Mode](./docs/screenshots/reader-reflow.png)
![Library Home](./docs/screenshots/library.png)

</details>

---

## 🎯 核心功能 (Features)

- **📐 原排版保真渲染引擎（Layout-Preserving Overlay）**
  - 自動偵測單欄、雙欄與跨欄混排（如全寬標題／圖說＋下方雙欄正文），還原正確學術閱讀順序並自動修復英文斷行連字（de-hyphenation）。
  - 智慧保護 **圖表 (Figures)、數據表格 (Tables)、獨立數學公式 (Equations)、頁首頁尾與旋轉浮水印**，僅原位覆蓋可翻譯正文，絕不破壞視覺資訊。
  - **防跑版自適應排版演算法**：計算段落下方安全餘裕（`maxBottomY`），動態微調行高與字級，杜絕文字重疊或遮擋下一段；超長段落自動提供懸浮展開檢視。
  - 一鍵切換 **「原排版」** 與 **「純淨精排（Reflow）」** 雙閱讀視圖。
- **🌐 雙軌翻譯引擎（零門檻上手 + AI 學術精譯）**
  - **開箱免設定免費引擎**：下載啟動即可翻譯，內建自動備援機制與常見學術章節校正（如 `Abstract → 摘要`）。
  - **BYOK AI 學術精譯**：支援 **Google Gemini、OpenAI、DeepSeek、Anthropic Claude、本地 Ollama** 與任何 OpenAI 相容端點，採用結構化批次翻譯減少延遲與 Token 消耗。
  - **頁級懶載入與 IndexedDB 本地快取**：自動翻譯當前頁面並背景預載下一頁，重開論文秒載入不重複計費；支援單段重譯與整頁重譯。
- **📚 學術術語庫（Glossary Protection）**
  - 鎖定專有名詞保留原文（如 `LLM`、`RAG`、`KV Cache`）或固定指定譯名，免費引擎透過佔位符預保護、AI 引擎透過系統提示詞雙重生效。
  - 內建「一鍵載入 AI / CS 常用術語範本」。
- **🔗 雙向同步定位與互動式精讀**
  - 支援左右同步捲動（可一鍵鎖定／解除）、可拖曳調整左右分割比例。
  - 點擊任一側段落即於對側高亮並自動捲動對齊。
  - **劃詞懸浮工具列**：在原文 PDF 反白文字立即彈出「即時查譯 / 學術概念白話解析」、「四色螢光標記」、「寫筆記」、「加入術語庫」。
  - **一鍵匯出 Markdown**：將閱讀標記與筆記，或整篇雙語對照稿直接匯出為 `.md`，無縫匯入 **Obsidian / Notion**。
- **📥 arXiv 直開 + 本機論文書架 + 三種質感主題**
  - 支援本機 PDF 拖曳匯入，或直接貼上 arXiv 連結／編號（內建 SSRF 防護驗證）一鍵開啟。
  - 提供 **雪白紙感（Paper Light）**、**護眼暖紙（Warm Sepia）**、**深夜專注（Dark Ink）** 三種編輯級閱讀主題。
  - **Local-First 隱私優先**：PDF 檔案、翻譯快取、筆記與 API Key 皆儲存於瀏覽器本機，無需設定任何資料庫。

---

## 🚀 一鍵啟動與快速開始 (One-Click Launch & Quick Start)

只需要安裝 **[Node.js 20+](https://nodejs.org/)**，下載專案後即可**雙擊一鍵啟動**（首次會自動安裝依賴與最佳化建置，之後每次開啟約 1 秒直達閱讀介面）：

| 作業系統 | 一鍵啟動方式 |
|---|---|
| **Windows** | 直接雙擊專案內的 **`Start-Bifolio.bat`**（自動啟動伺服器並開啟瀏覽器） |
| **macOS** | 直接雙擊 **`Start-Bifolio.command`**（首次若需授權可於終端機執行 `chmod +x Start-Bifolio.command`） |
| **Linux** | 執行 **`./start-bifolio.sh`**（或 `node scripts/launch.mjs`） |

> **小技巧**：如果系統已經開著，再點一次會直接開啟瀏覽器視窗而不重複啟動；若 Port 3000 已被佔用會自動切換至下一個可用埠號。修改程式碼後如需強制重新建置，執行 `Start-Bifolio.bat --rebuild` 即可。

### 開發者命令列啟動

```bash
git clone https://github.com/matthew930823/bifolio.git
cd bifolio
pnpm install
pnpm launch   # 一鍵建置、啟動並自動開啟瀏覽器（開發模式可用 pnpm dev）
```

開啟瀏覽器前往 **[http://localhost:3000](http://localhost:3000)**，拖入任何一篇 PDF 論文或貼上 arXiv 編號（例如 `2502.14802`）即可立即開始雙語精讀！

> 亦可使用 `npm install && npm run launch`，安裝時會透過 `postinstall` 自動將 `pdf.worker.min.mjs` 複製至 `public/`，完全離線可用。

### 選配：環境變數（可選）
所有 AI 模型的 API Key 均可直接在右上角「翻譯設定」介面中填入並儲存於瀏覽器本機；若你自行部署至團隊內部伺服器，也可以參考 [`.env.example`](./.env.example) 設定伺服器端預設金鑰。

---

## 🏗️ 系統架構與工程文件 (Architecture & Docs)

本專案依照完整軟體工程流程（SDLC）建構，詳細規格與演算法設計請參閱：
- **[需求規格書 (`docs/SRS.md`)](./docs/SRS.md)**
- **[系統架構與設計文件 (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
- **[貢獻指南 (`CONTRIBUTING.md`)](./CONTRIBUTING.md)**

```mermaid
flowchart LR
  PDF["Original PDF<br/>pdfjs-dist"] --> Analyzer["Layout Analyzer<br/>2-Col · Math/Table Guard"]
  Analyzer --> Scheduler["Lazy Page Scheduler<br/>Visible + Prefetch"]
  Scheduler --> Cache[("IndexedDB Cache<br/>Papers · Translations · Notes")]
  Scheduler --> API["Next.js API Proxy<br/>/api/translate · /api/explain · /api/arxiv"]
  API --> Free["Zero-Config Free Engine"]
  API --> LLM["BYOK LLMs<br/>Gemini · OpenAI · DeepSeek · Claude · Ollama"]
  Cache --> Overlay["Adaptive Layout Overlay<br/>Auto-Fit Typography · 3 Themes"]
```

---

## 🛠️ 開發與測試指令 (Scripts)

```bash
pnpm dev        # 啟動開發伺服器 (Turbopack)
pnpm build      # 建立 Production Build
pnpm start      # 啟動 Production 伺服器
pnpm typecheck  # 執行 TypeScript 嚴格型別檢查
pnpm lint       # 執行 ESLint 靜態分析
pnpm test       # 執行 Vitest 單元測試
```

---

## 📄 授權條款 (License)

本專案採用 [MIT License](./LICENSE) 開源授權，歡迎自由使用、修改與分享！
