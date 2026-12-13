# Software Requirements Specification (SRS)

**Project Name**: Bifolio — Layout-Preserving Bilingual Academic Paper Reader  
**Version**: 1.0.0  
**Date**: 2026-12-13  
**Status**: Approved for Implementation  

---

## 1. Purpose & Product Vision

Academic researchers, students, and engineers spend hours reading dense PDF papers written in English or other foreign languages. Traditional machine-translation workflows either require copy-pasting paragraphs manually or flatten PDFs into broken plain text that strips figures, mathematical equations, tables, and multi-column structure.

**Bifolio** solves this with a clean, refined, zero-friction **side-by-side bilingual paper reader**:
- **Left Pane**: Authentic high-DPI original PDF rendering with text selection, highlights, and block-level interactivity.
- **Right Pane**: Synchronized translated paper that **preserves the original PDF layout** (columns, figures, tables, charts, and display equations remain intact while translatable text blocks are seamlessly replaced in-place with overflow-safe typography), plus a one-click **Reflow Clean** reading mode for effortless long-form reading.

---

## 2. Target Users & Core Goals

1. **Zero-Friction Onboarding**: Anyone can open the app, drop a PDF (or paste an arXiv link), and immediately read a side-by-side translated paper without configuring API keys or databases.
2. **Layout Fidelity**: Preserve two-column structure, figures, charts, tables, and mathematical equations so the translated page visually aligns 1:1 with the original.
3. **Academic Accuracy**: Support custom terminology glossaries and BYOK LLM engines (OpenAI, Gemini, DeepSeek, Claude, local Ollama) for domain-accurate academic translation.
4. **Refined Editorial Aesthetic**: Minimalist, distraction-free workspace with Light, Warm Sepia, and Dark Ink themes; advanced tools remain tucked away until needed.
5. **Local-First Privacy**: Papers, translation caches, highlights, notes, and API keys stay in the user's browser (IndexedDB/LocalStorage). Server routes act strictly as stateless CORS/API proxies.

---

## 3. Functional Requirements

### FR-1: Paper Ingestion & Library Management
- **FR-1.1 Local PDF Upload**: Support drag-and-drop and file picker for `.pdf` files of arbitrary length.
- **FR-1.2 arXiv Direct Import**: Accept arXiv IDs (e.g., `2411.12345`), abstract URLs, or PDF URLs; fetch PDF bytes and bibliographic metadata via `/api/arxiv`.
- **FR-1.3 Local Paper Library**: Persist uploaded/imported papers locally in IndexedDB with metadata (title, page count, reading progress, last opened timestamp, thumbnail) so users can resume reading immediately.

### FR-2: Side-by-Side Dual-Pane Reader
- **FR-2.1 Synchronized Split View**: Left pane displays original PDF; right pane displays translated view. Users can drag the center divider to adjust split ratio or switch between Split / Original-only / Translated-only layouts.
- **FR-2.2 Bidirectional Synchronization**:
  - Toggleable synchronized scrolling between left and right panes.
  - Clicking any paragraph/block on either side highlights and scrolls to its exact counterpart on the opposite side.
- **FR-2.3 Dual Rendering Modes for Translated Pane**:
  - **Original Layout Mode (Default)**: Renders the original PDF page canvas to retain all figures, tables, borders, and math formulas, then overlays translated text blocks precisely over original text regions with background sampling and adaptive font fitting to prevent text overflow or overlap.
  - **Reflow Clean Mode**: Editorial flowing typography grouped cleanly by semantic block and page, synchronized with the left PDF.
- **FR-2.4 Navigation & Zoom**: Page jump, zoom controls (fit width / zoom in / zoom out), keyboard shortcuts (`←/→` page navigation, `Cmd/Ctrl+K` quick actions, `S` toggle sync).

### FR-3: PDF Structural & Layout Analysis
- **FR-3.1 Multi-Column Detection**: Automatically distinguish single-column, two-column, and mixed-layout academic pages (e.g., full-width title/abstract above two-column body, or full-width figures intersecting columns).
- **FR-3.2 Reading Order Reconstruction**: Order blocks naturally (top full-width → left column → right column → bottom full-width) and de-hyphenate line-wrapped words.
- **FR-3.3 Non-Text & Formula Protection**: Exclude rotated margin stamps (e.g., arXiv timestamps), running headers/footers, isolated figure/chart axis labels, and display mathematical equations from translation overwriting so visual artifacts stay crisp.
- **FR-3.4 Reference Handling**: Detect `References` / `Bibliography` sections and keep them untranslated by default (with a user setting to enable translating references).

### FR-4: Dual-Track Translation System & Glossary
- **FR-4.1 Zero-Config Free Translation Engine**: Built-in free translation backend working immediately out of the box with batch processing and fallback resilience.
- **FR-4.2 Academic LLM Translation (BYOK)**: Support OpenAI, Google Gemini, Anthropic Claude, DeepSeek, and custom OpenAI-compatible endpoints (including local Ollama) with academic-domain system prompting and batched structured output.
- **FR-4.3 On-Demand Lazy Translation & Caching**: Automatically translate visible pages plus prefetch the next page; cache every translated block locally in IndexedDB keyed by `(paperId, page, blockId, targetLang, provider, glossaryHash)`.
- **FR-4.4 Block-Level Re-Translation**: Allow one-click re-translation of any individual paragraph (or re-translating the current page) without re-translating the entire document.
- **FR-4.5 Academic Glossary**: Manage term rules (`keep original` or `fixed translation`), enforced both via prompt instructions (LLM mode) and placeholder protection (Free mode).

### FR-5: Active Reading Tools (Selection, Highlights, Notes & Export)
- **FR-5.1 Selection Popover**: Selecting text in the original PDF opens a minimal floating toolbar with actions:
  - **Instant Translate** (quick translation of selected phrase/sentence)
  - **Explain Academic Concept** (plain-language contextual explanation; enriched when LLM is configured)
  - **Highlight** (multi-color swatches: amber, mint, sky, rose)
  - **Add Note** (attach a margin note linked to page & quote)
- **FR-5.2 Highlights & Notes Drawer**: Collapsible right drawer showing all saved highlights and notes with page jump, editing, and deletion.
- **FR-5.3 Markdown Export**: Export either **Reading Notes & Highlights (Markdown)** or **Bilingual Side-by-Side Transcript (Markdown)** ready for Obsidian / Notion.

### FR-6: Visual Design & Themes
- **FR-6.1 Three Reading Themes**:
  - `Paper Light` (crisp archival white)
  - `Warm Sepia` (low-strain book paper)
  - `Dark Ink` (late-night reading with hue-preserving dark PDF canvas styling)
- **FR-6.2 Clean Minimal Chrome**: Compact single-row top bar, collapsible panels, smooth micro-interactions, clear status indicators (translation progress, engine badge, cache hits).

---

## 4. Non-Functional Requirements

- **NFR-1 Performance**: First page renders in < 1.5s for typical 10–30 page arXiv PDFs; virtualized/windowed page mounting avoids rendering all 50+ canvases at once.
- **NFR-2 Reliability & Security**:
  - Strict SSRF protection on `/api/arxiv` (only validated arXiv identifiers permitted).
  - API keys sent per-request over local/HTTPS transport and never logged or stored on disk server-side.
  - Graceful error banners and retry buttons on network or provider quota failure.
- **NFR-3 Maintainability**: Strict TypeScript (`strict: true`), modular separation between PDF analysis, translation providers, storage, and UI components, automated unit tests via Vitest, and CI verification via GitHub Actions.
- **NFR-4 Open-Source Readiness**: Complete documentation (`README.md`, `CONTRIBUTING.md`, `LICENSE`), `.env.example`, zero proprietary dependencies, one-command local startup (`pnpm install && pnpm dev`).

---

## 5. Acceptance Criteria

1. Loading `From RAG to Memory Non-Parametric Continual Learning for Large Language Models.pdf` renders crisp left-hand original PDF pages and layout-preserving translated right-hand pages without broken two-column order, overwritten charts/formulas, or overlapping paragraphs.
2. Zero-config translation translates pages immediately with no API key configured.
3. Custom glossary entries preserve specified terms accurately during translation.
4. Clicking a block on either pane highlights its twin on the opposite pane; scrolling stays synchronized when sync is enabled.
5. Selecting text triggers the popover for instant translation, explanation, highlighting, and note creation; Markdown export downloads a valid `.md` file.
6. All unit tests, ESLint, TypeScript typecheck, and production Next.js build pass cleanly.
