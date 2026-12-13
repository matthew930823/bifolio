'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Highlighter,
  Layers,
  Link2,
  Link2Off,
  Loader2,
  Moon,
  RefreshCw,
  Settings2,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  PROVIDER_PRESETS,
  TARGET_LANGUAGES,
  type AnnotationRecord,
  type BlockTranslationState,
  type GlossaryEntry,
  type HighlightColor,
  type LayoutBlock,
  type NormalizedBox,
  type PageLayout,
  type PaneLayout,
  type PaperRecord,
  type ReaderSettings,
} from '@/types';
import { analyzePdfPage, loadPdfDocument } from '@/lib/pdf/pdfLoader';
import { translateBlocksWithCache } from '@/lib/translation/client';
import {
  clearPaperTranslations,
  deleteAnnotation,
  listAnnotations,
  saveAnnotation,
  updatePaperMeta,
} from '@/lib/storage/db';
import {
  buildBilingualPaperMarkdown,
  buildNotesMarkdown,
  downloadMarkdownFile,
} from '@/lib/export/markdown';
import { OriginalPdfPage } from './OriginalPdfPage';
import { TranslatedPageOverlay } from './TranslatedPageOverlay';
import { ReflowPageView } from './ReflowPageView';
import { SelectionPopover, type ActiveSelectionInfo } from './SelectionPopover';
import { GlossaryDrawer } from '@/components/panels/GlossaryDrawer';
import { NotesDrawer } from '@/components/panels/NotesDrawer';

interface ReaderWorkspaceProps {
  paper: PaperRecord;
  pdfBuffer: ArrayBuffer;
  settings: ReaderSettings;
  glossary: GlossaryEntry[];
  onBackToLibrary: () => void;
  onUpdateSettings: (next: ReaderSettings) => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
  onAddGlossaryEntry: (entry: Omit<GlossaryEntry, 'id' | 'createdAt'>) => Promise<void>;
  onDeleteGlossaryEntry: (id: string) => Promise<void>;
  onPaperProgressChange: (paperId: string, currentPage: number) => void;
}

export function ReaderWorkspace({
  paper,
  pdfBuffer,
  settings,
  glossary,
  onBackToLibrary,
  onUpdateSettings,
  onCycleTheme,
  onOpenSettings,
  onAddGlossaryEntry,
  onDeleteGlossaryEntry,
  onPaperProgressChange,
}: ReaderWorkspaceProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(paper.pageCount || 1);
  const [pageAspectRatios, setPageAspectRatios] = useState<Map<number, number>>(new Map());
  const [currentPage, setCurrentPage] = useState(Math.max(1, paper.currentPage || 1));
  const [pageInput, setPageInput] = useState(String(Math.max(1, paper.currentPage || 1)));
  const [zoom, setZoom] = useState(1);
  const [paneLayout, setPaneLayout] = useState<PaneLayout>('split');
  const [splitRatio, setSplitRatio] = useState(50);

  const [layouts, setLayouts] = useState<Map<number, PageLayout>>(new Map());
  const [translations, setTranslations] = useState<Map<string, BlockTranslationState>>(new Map());
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [selectionInfo, setSelectionInfo] = useState<ActiveSelectionInfo | null>(null);

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [translatingPages, setTranslatingPages] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [paneWidth, setPaneWidth] = useState(600);

  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const scrollLeaderRef = useRef<'left' | 'right' | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightPagesRef = useRef<Set<number>>(new Set());
  const analyzedPagesRef = useRef<Map<number, PageLayout>>(new Map());
  const refSectionEndMapRef = useRef<Map<number, boolean>>(new Map());
  const translationsRef = useRef<Map<string, BlockTranslationState>>(translations);
  const currentPageRef = useRef<number>(currentPage);
  const draggingSplitRef = useRef(false);

  useEffect(() => {
    translationsRef.current = translations;
  }, [translations]);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  // Load PDF document & persisted annotations
  useEffect(() => {
    let alive = true;
    let loadedDoc: PDFDocumentProxy | null = null;

    async function init() {
      try {
        const doc = await loadPdfDocument(pdfBuffer);
        if (!alive) {
          doc.destroy().catch(() => {});
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);

        // Pre-read page 1 aspect ratio for crisp placeholder geometry
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (alive) {
          const map = new Map<number, number>();
          map.set(1, vp.width / vp.height);
          setPageAspectRatios(map);
        }

        const savedAnns = await listAnnotations(paper.id);
        if (alive) setAnnotations(savedAnns);
      } catch (err) {
        console.error('Failed to load PDF document:', err);
        if (alive) showToast('PDF 載入失敗，請重新選擇檔案');
      }
    }

    init();
    return () => {
      alive = false;
      loadedDoc?.destroy().catch(() => {});
    };
  }, [pdfBuffer, paper.id, showToast]);

  // Measure available pane width for crisp auto-fit PDF sizing
  useEffect(() => {
    const updateWidth = () => {
      const container = workspaceRef.current;
      if (!container) return;
      const totalW = container.clientWidth;
      const effectivePaneW =
        paneLayout === 'split'
          ? Math.min(totalW * (splitRatio / 100), totalW * ((100 - splitRatio) / 100))
          : totalW;
      const usable = Math.max(300, Math.min(820, effectivePaneW - 44));
      setPaneWidth(Math.round(usable));
    };

    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    if (workspaceRef.current) ro.observe(workspaceRef.current);
    return () => ro.disconnect();
  }, [paneLayout, splitRatio]);

  // Reset layout & translation caches in state whenever translation config changes
  const translationConfigKey = useMemo(() => {
    const model = settings.models[settings.provider] || PROVIDER_PRESETS[settings.provider].defaultModel;
    const gKey = glossary.map((g) => `${g.source}:${g.target}:${g.mode}`).join('|');
    return `${settings.targetLang}|${settings.provider}|${model}|${settings.translateReferences}|${gKey}`;
  }, [settings.targetLang, settings.provider, settings.models, settings.translateReferences, glossary]);

  useEffect(() => {
    inFlightPagesRef.current.clear();
    analyzedPagesRef.current.clear();
    refSectionEndMapRef.current.clear();
    translationsRef.current = new Map();
    setLayouts(new Map());
    setTranslations(new Map());
  }, [translationConfigKey]);

  // Ensure a page's layout is analyzed (and cached in memory)
  const ensurePageLayout = useCallback(
    async (pageNumber: number): Promise<PageLayout | null> => {
      if (!pdfDoc || pageNumber < 1 || pageNumber > pdfDoc.numPages) return null;
      const existing = analyzedPagesRef.current.get(pageNumber);
      if (existing) return existing;

      const startsInReferences = refSectionEndMapRef.current.get(pageNumber - 1) ?? false;
      const page = await pdfDoc.getPage(pageNumber);
      const { layout, endsInReferences } = await analyzePdfPage(page, pageNumber, {
        translateReferences: settings.translateReferences,
        startsInReferences,
      });

      analyzedPagesRef.current.set(pageNumber, layout);
      refSectionEndMapRef.current.set(pageNumber, endsInReferences);

      setPageAspectRatios((prev) => {
        if (prev.get(pageNumber) === layout.aspectRatio) return prev;
        const next = new Map(prev);
        next.set(pageNumber, layout.aspectRatio);
        return next;
      });
      setLayouts((prev) => {
        const next = new Map(prev);
        next.set(pageNumber, layout);
        return next;
      });

      return layout;
    },
    [pdfDoc, settings.translateReferences]
  );

  // Translate all translatable blocks on a page (with IndexedDB cache)
  const translatePage = useCallback(
    async (pageNumber: number, forceRefresh = false) => {
      if (!pdfDoc || pageNumber < 1 || pageNumber > pdfDoc.numPages) return;
      if (!forceRefresh && inFlightPagesRef.current.has(pageNumber)) return;

      const layout = await ensurePageLayout(pageNumber);
      if (!layout) return;

      const translatable = layout.blocks.filter((b) => b.translatable);
      if (translatable.length === 0) return;

      // Skip if every block is already done in memory and not forceRefresh
      if (!forceRefresh) {
        const allDone = translatable.every(
          (b) => translationsRef.current.get(b.id)?.status === 'done'
        );
        if (allDone) return;
      }

      inFlightPagesRef.current.add(pageNumber);
      setTranslatingPages((prev) => new Set(prev).add(pageNumber));

      // Mark blocks pending
      setTranslations((prev) => {
        const next = new Map(prev);
        for (const b of translatable) {
          const cur = next.get(b.id);
          if (forceRefresh || cur?.status !== 'done') {
            next.set(b.id, { status: 'pending', text: cur?.text });
          }
        }
        return next;
      });

      try {
        const translatedMap = await translateBlocksWithCache({
          paperId: paper.id,
          pageNumber,
          blocks: translatable,
          settings,
          glossary,
          forceRefresh,
        });

        setTranslations((prev) => {
          const next = new Map(prev);
          for (const b of translatable) {
            const hit = translatedMap.get(b.id);
            if (hit) {
              next.set(b.id, {
                status: 'done',
                text: hit.text,
                fromCache: hit.fromCache,
              });
            }
          }
          return next;
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '翻譯失敗';
        setTranslations((prev) => {
          const next = new Map(prev);
          for (const b of translatable) {
            const cur = next.get(b.id);
            if (!cur?.text) {
              next.set(b.id, { status: 'error', error: errMsg });
            } else {
              next.set(b.id, { status: 'done', text: cur.text });
            }
          }
          return next;
        });
        showToast(errMsg);
      } finally {
        inFlightPagesRef.current.delete(pageNumber);
        setTranslatingPages((prev) => {
          const next = new Set(prev);
          next.delete(pageNumber);
          return next;
        });
      }
    },
    [pdfDoc, ensurePageLayout, paper.id, settings, glossary, showToast]
  );

  // Single-block force re-translation
  const handleRetranslateBlock = useCallback(
    async (block: LayoutBlock) => {
      setTranslations((prev) => {
        const next = new Map(prev);
        next.set(block.id, { status: 'pending', text: prev.get(block.id)?.text });
        return next;
      });

      try {
        const map = await translateBlocksWithCache({
          paperId: paper.id,
          pageNumber: block.pageNumber,
          blocks: [block],
          settings,
          glossary,
          forceRefresh: true,
        });
        const hit = map.get(block.id);
        if (hit) {
          setTranslations((prev) => {
            const next = new Map(prev);
            next.set(block.id, { status: 'done', text: hit.text, fromCache: false });
            return next;
          });
          showToast('已更新段落譯文');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '重譯失敗';
        setTranslations((prev) => {
          const next = new Map(prev);
          next.set(block.id, { status: 'error', error: msg });
          return next;
        });
        showToast(msg);
      }
    },
    [paper.id, settings, glossary, showToast]
  );

  // Trigger layout analysis & lazy translation for currentPage (+ prefetch next page)
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    async function schedule() {
      await ensurePageLayout(currentPage);
      if (cancelled) return;
      if (settings.autoTranslateVisible) {
        await translatePage(currentPage);
      }
      if (cancelled) return;
      if (currentPage < pdfDoc!.numPages) {
        await ensurePageLayout(currentPage + 1);
        if (!cancelled && settings.autoTranslateVisible) {
          translatePage(currentPage + 1).catch(() => {});
        }
      }
    }

    schedule();
    return () => {
      cancelled = true;
    };
  }, [
    pdfDoc,
    currentPage,
    translationConfigKey,
    ensurePageLayout,
    translatePage,
    settings.autoTranslateVisible,
  ]);

  // Keep right pane aligned to currentPage immediately when switching between 原排版 and 純淨精排
  useEffect(() => {
    const rightEl = rightScrollRef.current;
    if (!rightEl) return;
    const targetPage = currentPageRef.current;
    const raf = requestAnimationFrame(() => {
      const targetEl = rightEl.querySelector<HTMLElement>(
        `[data-page-number="${targetPage}"]`
      );
      if (targetEl) {
        scrollLeaderRef.current = 'left';
        rightEl.scrollTop = Math.max(0, targetEl.offsetTop - 16);
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = setTimeout(() => {
          scrollLeaderRef.current = null;
        }, 160);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [settings.viewMode]);

  // Persist reading page progress gently
  useEffect(() => {
    setPageInput(String(currentPage));
    const timer = setTimeout(() => {
      updatePaperMeta(paper.id, { currentPage, lastOpenedAt: Date.now() }).catch(() => {});
      onPaperProgressChange(paper.id, currentPage);
    }, 500);
    return () => clearTimeout(timer);
  }, [currentPage, paper.id, onPaperProgressChange]);

  // Jump both panes to a target page number
  const scrollToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(numPages, targetPage));
      setCurrentPage(clamped);

      const jumpContainer = (container: HTMLDivElement | null) => {
        if (!container) return;
        const el = container.querySelector(`[data-page-number="${clamped}"]`) as HTMLElement | null;
        if (el) {
          container.scrollTo({ top: Math.max(0, el.offsetTop - 16), behavior: 'smooth' });
        }
      };

      scrollLeaderRef.current = 'left';
      jumpContainer(leftScrollRef.current);
      jumpContainer(rightScrollRef.current);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        scrollLeaderRef.current = null;
      }, 360);
    },
    [numPages]
  );

  // Bidirectional block click -> highlight & align counterpart on the opposite pane
  const handleSelectBlock = useCallback((block: LayoutBlock, sourceSide: 'left' | 'right') => {
    setActiveBlockId(block.id);
    const targetContainer = sourceSide === 'left' ? rightScrollRef.current : leftScrollRef.current;
    if (!targetContainer) return;

    const targetEl = targetContainer.querySelector(
      `[data-block-id="${block.id}"]`
    ) as HTMLElement | null;
    if (targetEl) {
      scrollLeaderRef.current = sourceSide;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        scrollLeaderRef.current = null;
      }, 380);
    }
  }, []);

  // Jitter-free bidirectional synchronized scrolling
  const handlePaneScroll = useCallback(
    (side: 'left' | 'right') => {
      const sourceEl = side === 'left' ? leftScrollRef.current : rightScrollRef.current;
      const targetEl = side === 'left' ? rightScrollRef.current : leftScrollRef.current;
      if (!sourceEl) return;

      // Detect active page at viewport center
      const pageNodes = Array.from(
        sourceEl.querySelectorAll<HTMLElement>('[data-page-number]')
      );
      const viewportMid = sourceEl.scrollTop + sourceEl.clientHeight * 0.35;
      let detectedPage = currentPage;
      let anchorNode: HTMLElement | null = null;

      for (const node of pageNodes) {
        const top = node.offsetTop;
        const bottom = top + node.offsetHeight;
        if (viewportMid >= top && viewportMid <= bottom + 24) {
          detectedPage = Number(node.dataset.pageNumber) || currentPage;
          anchorNode = node;
          break;
        }
      }

      if (detectedPage !== currentPage) {
        setCurrentPage(detectedPage);
      }

      if (!settings.syncScroll || !targetEl || paneLayout !== 'split') return;
      if (scrollLeaderRef.current && scrollLeaderRef.current !== side) return;

      scrollLeaderRef.current = side;

      if (settings.viewMode === 'layout-preserving') {
        // Both panes have identical 1:1 page heights in layout-preserving mode!
        targetEl.scrollTop = sourceEl.scrollTop;
      } else if (anchorNode) {
        // Interpolate page-local scroll fraction cleanly in Reflow mode
        const fraction = Math.max(
          0,
          Math.min(1, (sourceEl.scrollTop - anchorNode.offsetTop) / Math.max(1, anchorNode.offsetHeight))
        );
        const targetPageEl = targetEl.querySelector<HTMLElement>(
          `[data-page-number="${detectedPage}"]`
        );
        if (targetPageEl) {
          targetEl.scrollTop = targetPageEl.offsetTop + fraction * targetPageEl.offsetHeight;
        }
      }

      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        scrollLeaderRef.current = null;
      }, 110);
    },
    [currentPage, settings.syncScroll, settings.viewMode, paneLayout]
  );

  // Draggable split divider mouse listeners
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.max(26, Math.min(74, pct)));
    };
    const onUp = () => {
      if (draggingSplitRef.current) {
        draggingSplitRef.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        setSelectionInfo(null);
        setGlossaryOpen(false);
        setNotesOpen(false);
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (currentPage < numPages) {
          e.preventDefault();
          scrollToPage(currentPage + 1);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (currentPage > 1) {
          e.preventDefault();
          scrollToPage(currentPage - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, numPages, scrollToPage]);

  // Dismiss selection popover on outside mousedown
  useEffect(() => {
    const onMouseDown = () => {
      setSelectionInfo(null);
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Annotations CRUD (smart deduplication when re-highlighting the exact same span)
  const handleSaveAnnotation = async (payload: {
    pageNumber: number;
    side?: 'original' | 'translated';
    blockId?: string;
    quote: string;
    translation?: string;
    note: string;
    color: HighlightColor;
    rects?: NormalizedBox[];
  }) => {
    const now = Date.now();
    const side = payload.side ?? 'original';
    const normalizedQuote = payload.quote.trim();

    // If re-highlighting the same excerpt on the same page & side, update color/note instead of stacking duplicates
    const existing = annotations.find(
      (a) =>
        a.pageNumber === payload.pageNumber &&
        (a.side ?? 'original') === side &&
        a.quote.trim() === normalizedQuote
    );

    if (existing) {
      const updated: AnnotationRecord = {
        ...existing,
        color: payload.color,
        note: payload.note ? payload.note : existing.note,
        translation: payload.translation || existing.translation,
        rects: payload.rects && payload.rects.length > 0 ? payload.rects : existing.rects,
        updatedAt: now,
      };
      await saveAnnotation(updated);
      setAnnotations((prev) => prev.map((item) => (item.id === existing.id ? updated : item)));
      showToast(payload.note ? '已更新重點與筆記' : '已更新標記顏色');
      return;
    }

    const record: AnnotationRecord = {
      id: `ann-${now}-${Math.random().toString(36).slice(2, 7)}`,
      paperId: paper.id,
      pageNumber: payload.pageNumber,
      side,
      blockId: payload.blockId,
      quote: normalizedQuote,
      translation: payload.translation,
      note: payload.note,
      color: payload.color,
      rects: payload.rects,
      createdAt: now,
      updatedAt: now,
    };
    await saveAnnotation(record);
    setAnnotations((prev) =>
      [...prev, record].sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt)
    );
    showToast(payload.note ? '已儲存筆記與標記' : '已加入重點標記');
  };

  const handleUpdateAnnotationNote = async (ann: AnnotationRecord, nextNote: string) => {
    const updated: AnnotationRecord = { ...ann, note: nextNote, updatedAt: Date.now() };
    await saveAnnotation(updated);
    setAnnotations((prev) => prev.map((item) => (item.id === ann.id ? updated : item)));
    showToast('筆記已更新');
  };

  const handleDeleteAnnotation = async (id: string) => {
    await deleteAnnotation(id);
    setAnnotations((prev) => prev.filter((item) => item.id !== id));
    showToast('已刪除標記');
  };

  const handleAddNoteFromBlock = (block: LayoutBlock, translatedText?: string) => {
    handleSaveAnnotation({
      pageNumber: block.pageNumber,
      side: 'translated',
      blockId: block.id,
      quote: translatedText || block.text,
      translation: translatedText ? block.text : undefined,
      note: '',
      color: 'amber',
      rects: [block.bbox],
    });
    setNotesOpen(true);
  };

  const handleExportNotes = () => {
    const md = buildNotesMarkdown(paper, annotations);
    downloadMarkdownFile(`${paper.title}-notes.md`, md);
    showToast('已匯出閱讀筆記 Markdown');
  };

  const handleExportBilingual = () => {
    const md = buildBilingualPaperMarkdown(paper, layouts, translations);
    downloadMarkdownFile(`${paper.title}-bilingual.md`, md);
    showToast('已匯出雙語對照 Markdown');
  };

  const handleClearPaperCache = async () => {
    await clearPaperTranslations(paper.id);
    setTranslations(new Map());
    inFlightPagesRef.current.clear();
    translatePage(currentPage, true);
  };

  // Expose cache-clearing handler cleanly for parent Settings modal if needed
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__bifolioClearCache = handleClearPaperCache;
    return () => {
      delete (window as unknown as Record<string, unknown>).__bifolioClearCache;
    };
  });

  const renderedPageWidth = Math.round(paneWidth * zoom);
  const defaultAspectRatio = pageAspectRatios.get(1) ?? 0.772;
  const pages = useMemo(() => Array.from({ length: numPages }, (_, i) => i + 1), [numPages]);

  const activeProviderShort = PROVIDER_PRESETS[settings.provider].shortName;
  const activeLangShort =
    TARGET_LANGUAGES.find((l) => l.code === settings.targetLang)?.nativeName ?? settings.targetLang;
  const isCurrentPageTranslating = translatingPages.has(currentPage);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Ultra-Clean Single-Row Top Toolbar */}
      <header className="z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 px-3 backdrop-blur-md">
        {/* Left Cluster: Back + Title + Page Jump */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBackToLibrary}
            title="返回書架"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <h1
            title={paper.title}
            className="hidden max-w-[200px] truncate text-xs font-semibold text-[var(--text-primary)] xl:block"
          >
            {paper.title}
          </h1>

          <div className="hidden h-4 w-[1px] bg-[var(--border-hairline)] xl:block" />

          {/* Page Navigation */}
          <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1 py-0.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
              aria-label="上一頁"
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) scrollToPage(parsed);
              }}
              className="flex items-center gap-1 px-1"
            >
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = Number.parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed) && parsed !== currentPage) scrollToPage(parsed);
                  else setPageInput(String(currentPage));
                }}
                aria-label="頁碼"
                className="w-7 rounded bg-transparent text-center font-mono-code text-xs font-medium text-[var(--text-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
              />
              <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                / {numPages}
              </span>
            </form>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => scrollToPage(currentPage + 1)}
              aria-label="下一頁"
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center Cluster: View Mode + Split Mode + Zoom + Sync */}
        <div className="flex items-center gap-1.5">
          {/* Translation View Mode Segmented Pill */}
          <div className="flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, viewMode: 'layout-preserving' })}
              title="原排版保真模式：保留原論文雙欄、圖表與公式"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                settings.viewMode === 'layout-preserving'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>原排版</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, viewMode: 'reflow' })}
              title="純淨精排模式：雜誌級流式排版，適合輕鬆長讀"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                settings.viewMode === 'reflow'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>純淨精排</span>
            </button>
          </div>

          {/* Split / Original / Translated Toggle */}
          <div className="hidden items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 md:flex">
            {(
              [
                { id: 'split', label: '雙欄' },
                { id: 'original', label: '原文' },
                { id: 'translated', label: '譯文' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaneLayout(opt.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  paneLayout === opt.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Zoom Controls */}
          <div className="hidden items-center gap-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1 py-0.5 lg:flex">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.65, +(z - 0.1).toFixed(2)))}
              title="縮小"
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="重設縮放"
              className="min-w-[40px] text-center font-mono-code text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.1).toFixed(2)))}
              title="放大"
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Sync Scroll Lock */}
          {paneLayout === 'split' && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, syncScroll: !settings.syncScroll })}
              title={settings.syncScroll ? '已鎖定左右同步捲動（點擊解除）' : '已解除同步捲動（點擊鎖定）'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors ${
                settings.syncScroll
                  ? 'border-[var(--accent-ring)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {settings.syncScroll ? (
                <Link2 className="h-3.5 w-3.5" />
              ) : (
                <Link2Off className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">同步</span>
            </button>
          )}
        </div>

        {/* Right Cluster: Engine Status + Re-translate + Glossary + Notes + Theme */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            title="切換翻譯引擎、目標語言或填入 AI API Key"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {isCurrentPageTranslating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <Settings2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            <span className="hidden sm:inline">
              {activeProviderShort} · {activeLangShort}
            </span>
          </button>

          <button
            type="button"
            onClick={() => translatePage(currentPage, true)}
            title="強制重新翻譯目前頁面"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCurrentPageTranslating ? 'animate-spin text-[var(--accent)]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setGlossaryOpen(true)}
            title="學術術語庫 (Glossary)"
            className="relative inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <BookMarked className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">術語</span>
            {glossary.length > 0 && (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 font-mono-code text-[10px] font-medium text-[var(--accent)]">
                {glossary.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setNotesOpen(true)}
            title="重點標記、筆記與 Markdown 匯出"
            className="relative inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Highlighter className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">筆記</span>
            {annotations.length > 0 && (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 font-mono-code text-[10px] font-medium text-[var(--accent)]">
                {annotations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onCycleTheme}
            title="切換閱讀主題（雪白 / 暖紙 / 深墨）"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {settings.theme === 'paper-light' ? (
              <Sun className="h-4 w-4" />
            ) : settings.theme === 'warm-sepia' ? (
              <BookOpen className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div ref={workspaceRef} className="relative flex min-h-0 flex-1 overflow-hidden">
        {!pdfDoc ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
            <span>正在解析 PDF 論文排版結構...</span>
          </div>
        ) : (
          <>
            {/* Left Pane: Original PDF */}
            {paneLayout !== 'translated' && (
              <section
                ref={leftScrollRef}
                onScroll={() => handlePaneScroll('left')}
                style={{ width: paneLayout === 'split' ? `${splitRatio}%` : '100%' }}
                className="h-full overflow-y-auto px-4 pb-16 pt-4"
              >
                <div className="mx-auto mb-3 flex items-center justify-between px-1" style={{ maxWidth: renderedPageWidth }}>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    <Columns2 className="h-3 w-3" />
                    Original PDF · 原文
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    反白文字可查譯或劃重點 · 點擊段落同步定位
                  </span>
                </div>

                {pages.map((p) => {
                  const shouldRender = Math.abs(p - currentPage) <= 2;
                  return (
                    <OriginalPdfPage
                      key={`orig-${p}`}
                      doc={pdfDoc}
                      pageNumber={p}
                      width={renderedPageWidth}
                      aspectRatio={pageAspectRatios.get(p) ?? defaultAspectRatio}
                      shouldRender={shouldRender}
                      layout={layouts.get(p)}
                      activeBlockId={activeBlockId}
                      hoveredBlockId={hoveredBlockId}
                      annotations={annotations.filter(
                        (a) => a.pageNumber === p && (a.side ?? 'original') === 'original'
                      )}
                      onSelectBlock={(b) => handleSelectBlock(b, 'left')}
                      onHoverBlock={setHoveredBlockId}
                      onTextSelection={setSelectionInfo}
                    />
                  );
                })}
              </section>
            )}

            {/* Resizable Center Hairline Divider */}
            {paneLayout === 'split' && (
              <div
                role="separator"
                aria-orientation="vertical"
                title="左右拖曳調整比例（雙擊重設 50/50）"
                onMouseDown={() => {
                  draggingSplitRef.current = true;
                  document.body.style.cursor = 'col-resize';
                  document.body.style.userSelect = 'none';
                }}
                onDoubleClick={() => setSplitRatio(50)}
                className="group relative z-20 flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-transparent hover:bg-[var(--accent-soft)]"
              >
                <div className="h-full w-[1px] bg-[var(--border-hairline)] transition-colors group-hover:bg-[var(--accent)]" />
                <div className="absolute h-8 w-1 rounded-full bg-[var(--border-strong)] opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            )}

            {/* Right Pane: Translated View (Original Layout OR Reflow Clean) */}
            {paneLayout !== 'original' && (
              <section
                ref={rightScrollRef}
                onScroll={() => handlePaneScroll('right')}
                style={{ width: paneLayout === 'split' ? `${100 - splitRatio}%` : '100%' }}
                className="h-full overflow-y-auto px-4 pb-16 pt-4"
              >
                <div
                  className="mx-auto mb-3 flex items-center justify-between px-1"
                  style={{
                    maxWidth: settings.viewMode === 'layout-preserving' ? renderedPageWidth : 680,
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
                    <Layers className="h-3 w-3" />
                    {settings.viewMode === 'layout-preserving'
                      ? `Translated (${activeLangShort}) · 原排版保真`
                      : `Translated (${activeLangShort}) · 純淨精排`}
                  </span>
                  {isCurrentPageTranslating ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      正在翻譯第 {currentPage} 頁...
                    </span>
                  ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        反白譯文可劃重點與記筆記 · 懸停可單獨重譯
                      </span>
                  )}
                </div>

                {settings.viewMode === 'layout-preserving'
                  ? pages.map((p) => {
                      const shouldRender = Math.abs(p - currentPage) <= 2;
                      return (
                        <TranslatedPageOverlay
                          key={`tr-overlay-${p}`}
                          doc={pdfDoc}
                          pageNumber={p}
                          width={renderedPageWidth}
                          aspectRatio={pageAspectRatios.get(p) ?? defaultAspectRatio}
                          shouldRender={shouldRender}
                          layout={layouts.get(p)}
                          theme={settings.theme}
                          translations={translations}
                          annotations={annotations.filter(
                            (a) => a.pageNumber === p && a.side === 'translated'
                          )}
                          activeBlockId={activeBlockId}
                          hoveredBlockId={hoveredBlockId}
                          onSelectBlock={(b) => handleSelectBlock(b, 'right')}
                          onHoverBlock={setHoveredBlockId}
                          onRetranslateBlock={handleRetranslateBlock}
                          onAddNoteFromBlock={handleAddNoteFromBlock}
                          onTextSelection={setSelectionInfo}
                        />
                      );
                    })
                  : pages.map((p) => (
                      <ReflowPageView
                        key={`tr-reflow-${p}`}
                        pageNumber={p}
                        layout={layouts.get(p)}
                        translations={translations}
                        annotations={annotations.filter(
                          (a) => a.pageNumber === p && a.side === 'translated'
                        )}
                        activeBlockId={activeBlockId}
                        hoveredBlockId={hoveredBlockId}
                        fontScale={settings.reflowFontScale}
                        onSelectBlock={(b) => handleSelectBlock(b, 'right')}
                        onHoverBlock={setHoveredBlockId}
                        onRetranslateBlock={handleRetranslateBlock}
                        onRetranslatePage={(pn) => translatePage(pn, true)}
                        onAddNoteFromBlock={handleAddNoteFromBlock}
                        onTextSelection={setSelectionInfo}
                      />
                    ))}
              </section>
            )}
          </>
        )}
      </div>

      {/* Floating Selection Popover */}
      {selectionInfo && (
        <SelectionPopover
          selection={selectionInfo}
          settings={settings}
          glossary={glossary}
          onClose={() => setSelectionInfo(null)}
          onSaveAnnotation={(payload) => handleSaveAnnotation(payload)}
          onAddGlossaryTerm={(source, target) => {
            onAddGlossaryEntry({
              source,
              target,
              mode: 'translate',
              caseSensitive: false,
            }).then(() => showToast(`已將「${source}」加入術語庫`));
          }}
        />
      )}

      {/* Collapsible Glossary Drawer */}
      <GlossaryDrawer
        open={glossaryOpen}
        entries={glossary}
        onClose={() => setGlossaryOpen(false)}
        onAdd={onAddGlossaryEntry}
        onDelete={onDeleteGlossaryEntry}
        onRetranslateCurrentPage={() => translatePage(currentPage, true)}
      />

      {/* Collapsible Highlights & Notes Drawer */}
      <NotesDrawer
        open={notesOpen}
        annotations={annotations}
        onClose={() => setNotesOpen(false)}
        onJumpToPage={scrollToPage}
        onUpdateNote={handleUpdateAnnotationNote}
        onDelete={handleDeleteAnnotation}
        onExportNotesMarkdown={handleExportNotes}
        onExportBilingualMarkdown={handleExportBilingual}
      />

      {/* Minimal Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] -translate-x-1/2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
