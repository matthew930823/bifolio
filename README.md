# Bifolio

左右對照的雙語學術論文閱讀器。左邊顯示原本的 PDF，右邊直接把可翻譯段落原地換成譯文，盡量維持原本的雙欄排版、圖表、表格與數學公式，避免讀論文時一直切換視窗或排版跑掉。

預設免填 API Key 就能直接翻譯；如果有自己的 OpenAI、Gemini、DeepSeek、Claude 或本機 Ollama，也可以在設定裡切過去。

[![Latest Release](https://img.shields.io/github/v/release/matthew930823/bifolio?label=Release&color=26537C)](https://github.com/matthew930823/bifolio/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)](https://www.typescriptlang.org/)
[![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18)](./tests)

---

## 畫面預覽

### 原排版對照（雙欄正文、標題、作者欄、腳註與側邊 arXiv 編號保留）
![第 1 頁原排版對照](./docs/screenshots/reader-layout-page1.png)

### 圖表與數據保護（原圖不動，僅覆蓋圖說與下方雙欄文字）
![第 2 頁圖表與雙欄對照](./docs/screenshots/reader-layout-figure.png)

### 深色閱讀模式（紙面與譯文共用同一層反相濾鏡）
![深色主題閱讀畫面](./docs/screenshots/reader-dark.png)

<details>
<summary>展開查看「純淨精排模式」與「首頁書架」</summary>

![純淨精排模式](./docs/screenshots/reader-reflow.png)
![首頁與匯入介面](./docs/screenshots/library.png)

</details>

---

## 主要功能

### 閱讀與原排版處理
- **原排版覆蓋模式（預設）**：右側以原 PDF 畫布為底，只把偵測到的標題、摘要、正文、圖表說明替換成譯文；流程圖、長條圖、數據表格、獨立公式、頁首頁尾與旋轉浮水印都會原樣保留。
- **雙欄解析與斷行修正**：自動判斷單欄、雙欄或混排頁（例如跨欄大圖接下方雙欄），還原正確閱讀順序，並修復英文斷行連字與跨行網址（如換行斷開的 GitHub 連結）。
- **防重疊自適應字級**：依段落與下一段的垂直間距自動微調行高與字級，避免譯文溢出蓋到下一段；真的塞不下時可點開段落全文視窗對照原文。
- **純淨精排模式**：如果不習慣看窄窄的雙欄，可在上方工具列一鍵切到單欄流式排版，並自動對齊目前頁碼。
- **三種主題**：雪白紙感（Light）、護眼暖紙（Sepia）、深夜專注（Dark）。

### 翻譯與術語管理
- **免設定免費翻譯（三層自動備援）**：
  1. Google Translate 公開端點（整頁合併批次送譯，降低請求次數）。
  2. Wikimedia Foundation 的開源神經翻譯服務 MinT（`cxserver.wikimedia.org` / `translate.wmcloud.org`），搭配 `opencc-js` 轉成台灣繁體中文用語，遇到 Google 限流時自動接手。
  3. 按句切塊的 MyMemory 備援，不截斷長段落。
- **自訂 AI 模型（BYOK）**：支援 Google Gemini、OpenAI、DeepSeek、Anthropic Claude、本機 Ollama 及任何 OpenAI 相容端點。內建「一鍵從 API 抓取可用模型」按鈕，填完 API Key（或啟動本機 Ollama）即可即時同步最新模型清單，不需擔心預設名單過時；API Key 只存在你的瀏覽器本機。
- **術語庫（Glossary）與網址保護**：可設定特定術語保留原文（預設保護 `LLM`、`LLMs`、`RAG`、`Transformer`）或固定譯名；網址與 Email 會先換成佔位碼保護，翻完再原封不動放回。
- **本地快取與單段重譯**：翻譯結果存在瀏覽器 IndexedDB，重開同一篇不用重翻；滑鼠移到任一段落可單獨重譯，也能重譯整頁。

### 同步、劃線與匯出
- **雙向同步**：支援左右同步捲動（可隨時解除）、拖曳調整左右比例，點擊任一側段落會在另一側高亮定位。
- **雙側反白劃重點與筆記**：左側原文與右側譯文都可以直接反白文字，彈出工具列做即時查譯／概念解析、四色螢光標記、寫筆記或加入術語庫。螢光層採單一複合透明層，重複畫線也不會蓋住黑字。
- **匯出 Markdown**：可匯出「閱讀標記與筆記」或「雙語對照全文」`.md` 檔，方便直接整理進 Obsidian 或 Notion。
- **本機匯入與 arXiv 直開**：拖曳本機 PDF 或直接貼上 arXiv 網址／編號（例如 `2502.14802`）即可開啟，並自動記錄書架與閱讀頁碼。

---

## 快速下載與啟動

### 方式一：免安裝攜帶版（推薦，不需安裝 Node.js）

直接前往 **[GitHub Releases 頁面](https://github.com/matthew930823/bifolio/releases/latest)** 下載對應作業系統的壓縮包，已內建官方 Node.js 執行環境與編譯好的系統成品：

| 系統 | 下載檔案 | 啟動方式 |
|---|---|---|
| Windows（64 位元） | `Bifolio-v*-win-x64.zip` | 解壓縮後雙擊 **`Start-Bifolio.bat`** |
| macOS（Apple Silicon M1–M4） | `Bifolio-v*-macos-arm64.zip` | 解壓縮後雙擊 **`Start-Bifolio.command`** |
| macOS（Intel） | `Bifolio-v*-macos-x64.zip` | 解壓縮後雙擊 **`Start-Bifolio.command`** |
| Linux（x64） | `Bifolio-v*-linux-x64.tar.gz` | 解壓縮後執行 **`./start-bifolio.sh`** |

- 等待約 1～2 秒會自動開啟瀏覽器（預設 `http://localhost:3000`，若埠號被佔用會自動切換）。
- 使用期間請保持背景小視窗開啟；結束時直接關閉視窗或按 `Ctrl+C` 即可。
- **macOS 首次開啟提示**：若系統提示無法驗證開發者，對 `Start-Bifolio.command` 按右鍵選「打開」，或在終端機執行一次 `xattr -cr <解壓資料夾路徑>` 即可。
- **升級不丟資料**：書架、翻譯快取與閱讀筆記全部存在瀏覽器本機，下載新版本覆蓋執行不會遺失既有紀錄。

### 方式二：從原始碼啟動（適合開發或自行修改）

需要先安裝 **[Node.js 20+](https://nodejs.org/)**。下載專案後直接雙擊根目錄對應系統的啟動檔即可；第一次開啟會自動安裝相依套件並建置，之後每次開啟約 1～2 秒就會自動跳出瀏覽器。

| 系統 | 啟動方式 |
|---|---|
| Windows | 雙擊 **`Start-Bifolio.bat`**（或執行 `scripts/create-shortcut.ps1` 建立捷徑） |
| macOS | 雙擊 **`Start-Bifolio.command`** |
| Linux | 執行 **`./start-bifolio.sh`** |

如果系統已經開著，再點一次會直接開新分頁；修改程式碼後要重新建置，執行 `Start-Bifolio.bat --rebuild` 即可。

```bash
git clone https://github.com/matthew930823/bifolio.git
cd bifolio
pnpm install
pnpm launch     # 建置並啟動，完成後自動開瀏覽器（開發模式可用 pnpm dev）
```

> 沒有裝 `pnpm` 也可以直接用 `npm install && npm run launch`。安裝時會透過 `postinstall` 把 `pdf.worker.min.mjs` 複製到 `public/`，不需要連外部 CDN。

---

## 系統架構

整體採**本機優先（Local-First）**設計：PDF 檔案、解析結果、翻譯快取、螢光標記、筆記、術語表和 API Key 全部留在瀏覽器本機；Next.js 的 API Route 只負責無狀態轉發外部翻譯服務與下載 arXiv PDF（解決瀏覽器 CORS 限制）。

```mermaid
flowchart TB
  subgraph Client["瀏覽器端（本機優先）"]
    UI["閱讀介面<br/>書架 · 雙欄閱讀器 · 劃詞工具列 · 筆記與術語抽屜"]
    PDF["PDF 解析與版面分析<br/>pdfjs-dist · 雙欄分區 · 圖表/公式/網址保護"]
    Render["譯文渲染層<br/>原排版自適應字級覆蓋 · 純淨精排切換 · 複合螢光層"]
    Scheduler["分頁翻譯排程器<br/>目前頁優先 · 下一頁預載 · 術語佔位符保護"]
    IDB[("IndexedDB 本地儲存<br/>論文檔 · 翻譯快取 · 標記筆記 · 術語庫")]

    UI --> PDF
    PDF --> Render
    UI --> Scheduler
    Scheduler --> IDB
    Render --> IDB
    UI --> IDB
  end

  subgraph Server["Next.js 本機後端代理（無狀態）"]
    TranslateAPI["POST /api/translate<br/>多引擎翻譯路由"]
    ExplainAPI["POST /api/explain<br/>選取文字查譯與概念解析"]
    ModelsAPI["POST /api/models<br/>即時查詢各家可用模型清單"]
    ArxivAPI["GET /api/arxiv<br/>arXiv 編號驗證與 PDF 下載代理"]
  end

  subgraph External["外部服務"]
    FreePool["免費翻譯備援池<br/>Google GTX 批次 → Wikimedia MinT + OpenCC → MyMemory"]
    LLM["自訂 AI 模型（選用）<br/>Gemini · OpenAI · DeepSeek · Claude · Ollama"]
    Arxiv["arxiv.org"]
  end

  Scheduler --> TranslateAPI
  UI --> ExplainAPI
  UI --> ArxivAPI

  TranslateAPI --> FreePool
  TranslateAPI --> LLM
  ExplainAPI --> FreePool
  ExplainAPI --> LLM
  ModelsAPI --> LLM
  ArxivAPI --> Arxiv
```

### 專案目錄與開發文件

- [`docs/SRS.md`](./docs/SRS.md)：需求規格書
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)：系統設計與模組說明
- [`CONTRIBUTING.md`](./CONTRIBUTING.md)：開發規範與貢獻方式
- [`docs/ci.workflow.yml`](./docs/ci.workflow.yml)：GitHub Actions CI 範本（移至 `.github/workflows/ci.yml` 即可啟用）
- [`docs/release.workflow.yml`](./docs/release.workflow.yml)：GitHub Actions 跨平台 Release 自動打包範本（移至 `.github/workflows/release.yml` 後，推 `v*` tag 即自動發布四平台免安裝包）

---

## 常用指令

```bash
pnpm launch            # 一鍵啟動正式版並開啟瀏覽器
pnpm dev               # 啟動開發伺服器（Turbopack）
pnpm build             # 建立正式版建置檔
pnpm package:portable  # 打包四平台免安裝攜帶版至 release-dist/
pnpm typecheck         # TypeScript 型別檢查
pnpm lint              # ESLint 檢查
pnpm test              # 執行 Vitest 單元測試
```

## 授權

[MIT License](./LICENSE)
