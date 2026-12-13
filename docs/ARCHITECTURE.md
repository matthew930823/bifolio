# System Design & Architecture Document (SDD)

**Project**: Bifolio  
**Stack**: Next.js 15 (App Router) · React 19 · TypeScript 5 · Tailwind CSS · `pdfjs-dist` · IndexedDB (`idb`) · Vitest  

---

## 1. High-Level Architecture

Bifolio follows a **Local-First Hybrid Architecture**: all heavy document state (PDF binaries, parsed layouts, translation cache, highlights, notes, glossary, and API keys) lives locally in the user's browser via IndexedDB, while lightweight stateless Next.js Route Handlers act as CORS-free proxies for external translation services and arXiv PDF downloads.

```mermaid
flowchart TB
  subgraph Client["Browser Client (Local-First)"]
    UI["Workspace UI<br/>Header · Split Reader · Drawers · Popover"]
    PDFEngine["PDF Layout Engine<br/>pdfjs-dist + LayoutAnalyzer"]
    Overlay["Adaptive Overlay Renderer<br/>Canvas Bg Sampling + Auto-Fit Typography"]
    Queue["Translation Scheduler<br/>Visible-Page Priority + Prefetch + Batching"]
    Store["Local Persistence (IndexedDB)<br/>papers · pdfBlobs · translations · annotations · glossary"]

    UI --> PDFEngine
    PDFEngine --> Overlay
    UI --> Queue
    Queue --> Store
    Overlay --> Store
    UI --> Store
  end

  subgraph Server["Next.js App Router API Proxy (Stateless)"]
    TAPI["POST /api/translate<br/>Provider Strategy Router"]
    EAPI["POST /api/explain<br/>Selection Translate & Explain"]
    AAPI["GET /api/arxiv<br/>Validated arXiv Proxy"]
  end

  subgraph External["External Services"]
    Free["Free Translation Engine<br/>(Zero-Config + Fallback)"]
    LLMs["BYOK LLM Providers<br/>OpenAI · Gemini · Claude · DeepSeek · Ollama"]
    Arxiv["arxiv.org / export.arxiv.org"]
  end

  Queue --> TAPI
  UI --> EAPI
  UI --> AAPI

  TAPI --> Free
  TAPI --> LLMs
  EAPI --> Free
  EAPI --> LLMs
  AAPI --> Arxiv
```

---

## 2. Directory Structure

```text
bifolio/
├── docs/
│   ├── SRS.md                       # Software Requirements Specification
│   └── ARCHITECTURE.md              # System & UI Design Document
├── public/
│   └── pdf.worker.min.mjs           # Local PDF.js worker (copied on postinstall)
├── src/
│   ├── app/
│   │   ├── layout.tsx               # Root layout, editorial fonts, theme bootstrap
│   │   ├── globals.css              # Design tokens (Paper Light / Warm Sepia / Dark Ink)
│   │   ├── page.tsx                 # Main application entry (Library ↔ Reader shell)
│   │   └── api/
│   │       ├── translate/route.ts   # Multi-provider batch translation proxy
│   │       ├── explain/route.ts     # Selection quick-translate & academic explainer
│   │       └── arxiv/route.ts       # SSRF-safe arXiv PDF & metadata proxy
│   ├── components/
│   │   ├── library/                 # Home / Library view, dropzone, arXiv importer
│   │   ├── reader/
│   │   │   ├── ReaderWorkspace.tsx  # Split-pane controller, sync scroll, keyboard nav
│   │   │   ├── OriginalPdfPane.tsx  # Left pane: high-DPI PDF canvas + text layer + block highlight
│   │   │   ├── TranslatedPane.tsx   # Right pane: Layout-Preserving & Reflow views
│   │   │   ├── TranslatedPageOverlay.tsx # Auto-fit non-overlapping translated block overlay
│   │   │   ├── ReflowPageView.tsx   # Clean editorial flowing translation view
│   │   │   └── SelectionPopover.tsx # Floating quick-translate / explain / highlight menu
│   │   ├── panels/
│   │   │   ├── SettingsModal.tsx    # Engine selection, BYOK config, theme, target language
│   │   │   ├── GlossaryDrawer.tsx   # Terminology rule editor
│   │   │   └── NotesDrawer.tsx      # Highlights, notes & Markdown exporter
│   │   └── ui/                      # Shared minimalist primitives (Button, Badge, Modal, Toast)
│   ├── lib/
│   │   ├── pdf/
│   │   │   ├── pdfLoader.ts         # pdfjs-dist initialization & document loading
│   │   │   ├── layoutAnalyzer.ts    # Multi-column spatial clustering & protection heuristics
│   │   │   └── bgSampler.ts         # Canvas edge-pixel median background sampler
│   │   ├── translation/
│   │   │   ├── types.ts             # Provider interfaces & request/response schemas
│   │   │   ├── glossary.ts          # Glossary placeholder protection & prompt injection
│   │   │   ├── providers.ts         # Free Google/MyMemory, OpenAI-compat, Gemini, Claude
│   │   │   └── queue.ts             # Page-priority batch translation scheduler
│   │   ├── storage/
│   │   │   └── db.ts                # Typed IndexedDB repository (idb)
│   │   ├── export/
│   │   │   └── markdown.ts          # Bilingual paper & reading-notes Markdown generator
│   │   └── arxiv.ts                 # arXiv ID parser & strict validator
│   └── types/
│       └── index.ts                 # Shared domain types
├── tests/                           # Vitest unit & integration test suites
└── .github/workflows/ci.yml         # Lint, typecheck, test, and build CI
```

---

## 3. Core Algorithm: Layout-Preserving PDF Translation

Preserving academic paper layout without breaking figures, equations, or columns relies on a 5-stage deterministic pipeline:

```mermaid
flowchart LR
  A["1. Raw Text Runs<br/>Viewport Transform"] --> B["2. Visual Line Split<br/>Gutter Gap Break"]
  B --> C["3. Column & Zone Map<br/>Full / Left / Right Bands"]
  C --> D["4. Protection Filter<br/>Skip Math · Charts · Stamps"]
  D --> E["5. Paragraph Merge<br/>De-hyphenate + Slack Calc"]
  E --> F["6. Adaptive Overlay<br/>Bg Sample + Auto-Fit Font"]
```

### Stage Details
1. **Viewport Normalization**: Transform every `TextItem` into normalized `[0..1]` top-left coordinates; discard rotated margin watermarks (`|angle| > 15°`).
2. **Column-Aware Line Assembly**: Group items on matching baselines (`|Δy| <= 0.45 * minH`), splitting horizontally across column gutters (`gap > max(2.2 * fontSize, 0.035 * pageWidth)`).
3. **Zone & Band Partitioning**: Build a horizontal density profile around `x ∈ [0.40, 0.60]` to detect two-column gutters. Partition the page vertically into bands separated by full-width spanning regions (title/abstract, wide figures/tables), preserving exact reading order: full-width band → left column → right column → next band.
4. **Element Classification & Protection**:
   - `metadata`: isolated header/footer/page numbers (`y < 0.055` or `y > 0.935`).
   - `formula`: high math-symbol density, math font families (`CMMI`/`CMSY`/`CMEX`/`Math`), or equation tags `(1)`. Preserved untouched on the original canvas.
   - `figure_label`: short isolated labels/numbers inside sparse diagram regions or numeric table cells. Preserved untouched.
   - `reference`: blocks following a `References` / `Bibliography` heading (untranslated by default, user-toggleable).
   - `title`, `heading`, `caption`, `list`, `paragraph`, `footnote`: marked `translatable: true`.
5. **Anti-Overflow Adaptive Typography**:
   - Each block records `maxBottomY` (vertical boundary before the next block in the same column/band).
   - Overlay samples the exact local background color along the block perimeter on the rendered PDF canvas.
   - An iterative binary-search fitter scales `fontSize` (from `0.94×` visual equivalent down to `0.66×` minimum floor) and `lineHeight` (`1.36` → `1.15`) so translated text fits cleanly inside `[bbox.height, safeMaxHeight]` without ever overlapping neighboring blocks.

---

## 4. Visual & Editorial Design System

- **Aesthetic Direction**: Archival Minimalism inspired by scholarly print typography, Linear's crisp utility chrome, and Notion's calm focus.
- **Typography**:
  - UI Chrome: `Inter` / `Noto Sans TC`
  - Editorial Headings & Reflow Body: `Newsreader` / `Noto Serif TC` paired with clean `Noto Sans TC` for compact layout-preserving overlays (serif/sans-serif crisp readability at small academic column sizes).
  - Code / Shortcuts / Identifiers: `JetBrains Mono`
- **Three Curated Themes (CSS Variables)**:
  - **Paper Light**: Canvas `#F6F5F1`, Elevated Surface `#FFFFFF`, Ink `#1A1A18`, Secondary Ink `#64635E`, Hairline Border `#E6E4DD`, Accent `#2B5B84` (Scholarly Indigo-Slate).
  - **Warm Sepia**: Canvas `#F2ECE1`, Elevated Surface `#FAF6EE`, Ink `#2C241B`, Secondary Ink `#726454`, Hairline Border `#E2D8C8`, Accent `#8B5A2B` (Archival Umber).
  - **Dark Ink**: Canvas `#141517`, Elevated Surface `#1C1E21`, Ink `#ECEAE4`, Secondary Ink `#9A9890`, Hairline Border `#2B2E33`, Accent `#6BA3D6` (Soft Slate Blue).

---

## 5. Data Models (IndexedDB)

| Object Store | Key Path | Purpose |
|---|---|---|
| `papers` | `id` (SHA-256 or UUID) | Metadata, title, source, arxivId, pageCount, currentPage, lastOpenedAt, thumbnailDataUrl |
| `pdfBlobs` | `paperId` | Raw `ArrayBuffer` of PDF document |
| `translations` | `cacheKey` | Cached translated text per `(paperId, pageNumber, blockId, targetLang, providerKey, glossaryHash)` |
| `annotations` | `id` | Highlights & notes linked to `paperId`, `pageNumber`, optional `blockId`, `quote`, `note`, `color` |
| `glossary` | `id` | Custom academic terminology rules (`source`, `target`, `mode`, `caseSensitive`) |

---

## 6. Security & Privacy Considerations

- **No Server-Side Persistence**: Uploaded PDFs never leave the user's browser; only extracted text snippets are sent to the configured translation provider when translating.
- **SSRF Defense**: `/api/arxiv` strictly validates arXiv ID regexes and constructs allowlisted `https://arxiv.org/pdf/...` and `https://export.arxiv.org/api/query?...` URLs; arbitrary URLs are rejected with HTTP `400`.
- **Safe API Key Handling**: User-provided LLM keys reside in browser `localStorage` and are transmitted only in per-request JSON headers/body to `/api/translate` or `/api/explain`, with zero server-side logging.
