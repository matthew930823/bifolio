'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, Copy, Maximize2, MessageSquarePlus, RefreshCw } from 'lucide-react';
import type {
  AnnotationRecord,
  BlockTranslationState,
  HighlightColor,
  LayoutBlock,
  NormalizedBox,
  PageLayout,
  ThemeId,
} from '@/types';
import { sampleBlockBackground } from '@/lib/pdf/bgSampler';

const TRANSLATED_HIGHLIGHT_SOLID: Record<HighlightColor, string> = {
  amber: '#fde047',
  mint: '#6ee7b7',
  sky: '#7dd3fc',
  rose: '#fda4af',
};

interface TranslatedPageOverlayProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  aspectRatio: number;
  shouldRender: boolean;
  layout?: PageLayout;
  theme: ThemeId;
  translations: Map<string, BlockTranslationState>;
  annotations: AnnotationRecord[];
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  onSelectBlock: (block: LayoutBlock) => void;
  onHoverBlock: (blockId: string | null) => void;
  onRetranslateBlock: (block: LayoutBlock) => void;
  onAddNoteFromBlock: (block: LayoutBlock, translatedText?: string) => void;
  onTextSelection: (payload: {
    pageNumber: number;
    side: 'original' | 'translated';
    blockId?: string;
    text: string;
    context?: string;
    rects: NormalizedBox[];
    anchorX: number;
    anchorY: number;
  }) => void;
}

export function TranslatedPageOverlay({
  doc,
  pageNumber,
  width,
  aspectRatio,
  shouldRender,
  layout,
  theme,
  translations,
  annotations,
  activeBlockId,
  hoveredBlockId,
  onSelectBlock,
  onHoverBlock,
  onRetranslateBlock,
  onAddNoteFromBlock,
  onTextSelection,
}: TranslatedPageOverlayProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendered, setRendered] = useState(false);
  const [bgMap, setBgMap] = useState<Map<string, string>>(new Map());
  const [expandedBlock, setExpandedBlock] = useState<{
    block: LayoutBlock;
    text: string;
  } | null>(null);

  const height = Math.round(width / (aspectRatio || 0.772));

  useEffect(() => {
    if (!shouldRender) {
      setRendered(false);
      return;
    }

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderCanvas() {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        const scale = width / baseVp.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(viewport.width * dpr);
        canvas.height = Math.round(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          console.error(`Failed to render translated canvas page ${pageNumber}:`, err);
        }
      }
    }

    renderCanvas();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancel errors
      }
    };
  }, [doc, pageNumber, width, shouldRender]);

  // Sample exact light-space background colors around each translatable block
  useEffect(() => {
    if (!rendered || !layout || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const nextMap = new Map<string, string>();
    for (const block of layout.blocks) {
      if (!block.translatable) continue;
      nextMap.set(block.id, sampleBlockBackground(canvas, block.bbox));
    }
    setBgMap(nextMap);
  }, [rendered, layout, theme]);

  const translatableBlocks = layout?.blocks.filter((b) => b.translatable) ?? [];

  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2) return;

    const surface = surfaceRef.current;
    if (!surface) return;

    const range = sel.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return;

    const surfaceRect = surface.getBoundingClientRect();
    if (surfaceRect.width === 0 || surfaceRect.height === 0) return;

    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1 && r.height > 1
    );
    if (clientRects.length === 0) return;

    const normalizedRects: NormalizedBox[] = clientRects.map((r) => ({
      x: Math.max(0, (r.left - surfaceRect.left) / surfaceRect.width),
      y: Math.max(0, (r.top - surfaceRect.top) / surfaceRect.height),
      width: Math.min(1, r.width / surfaceRect.width),
      height: Math.min(1, r.height / surfaceRect.height),
    }));

    const bounding = range.getBoundingClientRect();
    const midY = (bounding.top + bounding.height / 2 - surfaceRect.top) / surfaceRect.height;
    const midX = (bounding.left + bounding.width / 2 - surfaceRect.left) / surfaceRect.width;
    const matchingBlock = layout?.blocks.find(
      (b) =>
        midX >= b.bbox.x - 0.02 &&
        midX <= b.bbox.x + b.bbox.width + 0.02 &&
        midY >= b.bbox.y - 0.02 &&
        midY <= b.bbox.y + b.bbox.height + 0.02
    );

    onTextSelection({
      pageNumber,
      side: 'translated',
      blockId: matchingBlock?.id,
      text,
      context: matchingBlock?.text,
      rects: normalizedRects,
      anchorX: bounding.left + bounding.width / 2,
      anchorY: bounding.top,
    });
  };

  return (
    <div
      data-page-number={pageNumber}
      className="relative mx-auto mb-5"
      style={{ width, height }}
    >
      <div
        className="relative h-full w-full overflow-hidden rounded-[6px] bg-white"
        style={{ boxShadow: 'var(--page-shadow)' }}
      >
        {/* Unified theme-filtered surface: canvas + translated overlays + highlights transform identically */}
        <div
          ref={surfaceRef}
          onMouseUp={handleMouseUp}
          className="bifolio-pdf-surface relative h-full w-full bg-white"
        >
          {/* Original PDF canvas retains 100% of figures, charts, formulas, tables, borders & margins */}
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
          />

          {/* Layout-Preserving Adaptive Translated Block Overlays */}
          {rendered && translatableBlocks.length > 0 && (
            <div className="absolute inset-0 z-[2]">
              {translatableBlocks.map((block) => (
                <AdaptiveTranslatedBlock
                  key={block.id}
                  block={block}
                  pageHeight={height}
                  bgColor={bgMap.get(block.id) ?? '#ffffff'}
                  state={translations.get(block.id)}
                  isActive={activeBlockId === block.id}
                  isHovered={hoveredBlockId === block.id}
                  onSelect={() => onSelectBlock(block)}
                  onHover={(hovered) => onHoverBlock(hovered ? block.id : null)}
                  onRetranslate={() => onRetranslateBlock(block)}
                  onAddNote={(txt) => onAddNoteFromBlock(block, txt)}
                  onExpand={(txt) => setExpandedBlock({ block, text: txt })}
                />
              ))}
            </div>
          )}

          {/* Saved highlights on translated pane (non-stacking light-space multiply composite layer) */}
          {rendered && annotations.length > 0 && (
            <div className="bifolio-highlight-layer-lightspace z-[13]">
              {annotations.map((ann) =>
                (ann.rects ?? []).map((r, idx) => (
                  <div
                    key={`${ann.id}-${idx}`}
                    className="absolute rounded-[2px]"
                    style={{
                      left: `${r.x * 100}%`,
                      top: `${r.y * 100}%`,
                      width: `${r.width * 100}%`,
                      height: `${r.height * 100}%`,
                      backgroundColor: TRANSLATED_HIGHLIGHT_SOLID[ann.color],
                    }}
                  />
                ))
              )}
            </div>
          )}
        </div>

        {!rendered && (
          <div className="absolute inset-0 z-[4] flex items-center justify-center bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
            載入譯文第 {pageNumber} 頁...
          </div>
        )}

        {/* Expanded full-comfort preview popover for ultra-dense blocks */}
        {expandedBlock && (
          <div
            className="absolute inset-0 z-[20] flex items-center justify-center bg-black/25 p-5 backdrop-blur-[2px]"
            onClick={() => setExpandedBlock(null)}
          >
            <div
              className="max-h-[82%] w-full max-w-[90%] overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  段落全文檢視 · 第 {pageNumber} 頁
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedBlock(null)}
                  className="rounded-md px-2 py-0.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  關閉
                </button>
              </div>
              <p className="mb-4 text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                {expandedBlock.text}
              </p>
              <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                <div className="mb-1 font-medium text-[var(--text-muted)]">原文</div>
                {expandedBlock.block.text}
              </div>
            </div>
          </div>
        )}

        {/* Subtle page badge */}
        <div className="pointer-events-none absolute bottom-2 right-2.5 z-[3] rounded-full bg-[var(--bg-surface)]/80 px-2 py-0.5 font-mono-code text-[10px] text-[var(--text-muted)] backdrop-blur-sm">
          {pageNumber}
        </div>
      </div>
    </div>
  );
}

interface AdaptiveTranslatedBlockProps {
  block: LayoutBlock;
  pageHeight: number;
  bgColor: string;
  state?: BlockTranslationState;
  isActive: boolean;
  isHovered: boolean;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
  onRetranslate: () => void;
  onAddNote: (translatedText?: string) => void;
  onExpand: (translatedText: string) => void;
}

function AdaptiveTranslatedBlock({
  block,
  pageHeight,
  bgColor,
  state,
  isActive,
  isHovered,
  onSelect,
  onHover,
  onRetranslate,
  onAddNote,
  onExpand,
}: AdaptiveTranslatedBlockProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const isTitle = block.kind === 'title';
  const isHeading = block.kind === 'heading';
  const isCaption = block.kind === 'caption';
  const isFootnote = block.kind === 'footnote';

  // Target visual font size matching the original PDF text (CJK visually reads slightly larger than Latin at equal px)
  const baseFontPx = Math.max(
    8.5,
    Math.min(28, block.fontSizeRatio * pageHeight * (isTitle ? 0.96 : isHeading ? 0.94 : 0.9))
  );
  const baseLineHeight = isTitle ? 1.24 : isHeading ? 1.25 : 1.32;

  const boxHeightPx = Math.max(12, block.bbox.height * pageHeight + 3);
  const maxSafeHeightPx = Math.max(
    boxHeightPx,
    (block.maxBottomY - block.bbox.y) * pageHeight + 2
  );

  const [fittedStyle, setFittedStyle] = useState<{
    fontSize: number;
    lineHeight: number;
    heightPx: number;
    clipped: boolean;
  }>({
    fontSize: baseFontPx,
    lineHeight: baseLineHeight,
    heightPx: boxHeightPx,
    clipped: false,
  });

  const translatedText = state?.text;

  // Deterministic anti-overflow auto-fit algorithm:
  // Ensures translated text NEVER overlaps the next paragraph or figure below it.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el || !translatedText) return;

    const minFontPx = Math.max(7.6, baseFontPx * 0.66);
    const font = baseFontPx;
    let lh = baseLineHeight;
    let targetHeight = boxHeightPx;

    const measure = (f: number, l: number) => {
      el.style.fontSize = `${f.toFixed(2)}px`;
      el.style.lineHeight = String(l);
      return el.scrollHeight;
    };

    let needed = measure(font, lh);

    // 1. If it fits comfortably inside original bbox, keep original box height
    if (needed <= boxHeightPx + 1) {
      setFittedStyle({ fontSize: font, lineHeight: lh, heightPx: boxHeightPx, clipped: false });
      return;
    }

    // 2. If it fits within safe slack (before touching next block), expand smoothly into slack
    if (needed <= maxSafeHeightPx) {
      setFittedStyle({
        fontSize: font,
        lineHeight: lh,
        heightPx: Math.ceil(needed),
        clipped: false,
      });
      return;
    }

    // 3. Tighten line-height slightly first before reducing font size
    lh = isTitle || isHeading ? 1.15 : 1.19;
    needed = measure(font, lh);
    if (needed <= maxSafeHeightPx) {
      setFittedStyle({
        fontSize: font,
        lineHeight: lh,
        heightPx: Math.max(boxHeightPx, Math.ceil(needed)),
        clipped: false,
      });
      return;
    }

    // 4. Binary-search optimal font size between [minFontPx, baseFontPx] that fits inside maxSafeHeightPx
    let low = minFontPx;
    let high = baseFontPx;
    let bestFont = minFontPx;

    for (let iter = 0; iter < 8; iter++) {
      const mid = (low + high) / 2;
      const h = measure(mid, lh);
      if (h <= maxSafeHeightPx) {
        bestFont = mid;
        low = mid;
      } else {
        high = mid;
      }
    }

    const finalNeeded = measure(bestFont, lh);
    const clipped = finalNeeded > maxSafeHeightPx + 2;
    targetHeight = Math.max(boxHeightPx, Math.min(maxSafeHeightPx, Math.ceil(finalNeeded)));

    setFittedStyle({
      fontSize: bestFont,
      lineHeight: lh,
      heightPx: targetHeight,
      clipped,
    });
  }, [translatedText, baseFontPx, baseLineHeight, boxHeightPx, maxSafeHeightPx, isTitle, isHeading]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!translatedText) return;
    navigator.clipboard.writeText(translatedText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const isPending = state?.status === 'pending';
  const isError = state?.status === 'error';
  const hasTranslation = Boolean(translatedText);

  // If idle and not translated yet, stay transparent so original PDF remains readable until translated
  if (!hasTranslation && !isPending && !isError) {
    return (
      <div
        data-block-id={block.id}
        onClick={onSelect}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        className="absolute cursor-pointer rounded-[3px] transition-all"
        style={{
          left: `calc(${block.bbox.x * 100}% - 2px)`,
          top: `calc(${block.bbox.y * 100}% - 1px)`,
          width: `calc(${block.bbox.width * 100}% + 4px)`,
          height: `${boxHeightPx}px`,
          outline: isActive || isHovered ? '1px dashed var(--accent-ring)' : 'none',
          backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
        }}
      />
    );
  }

  const handleBlockClick = () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    onSelect();
  };

  return (
    <div
      data-block-id={block.id}
      onClick={handleBlockClick}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className="group absolute cursor-text select-text rounded-[3px] transition-shadow duration-150"
      style={{
        left: `calc(${block.bbox.x * 100}% - 2px)`,
        top: `calc(${block.bbox.y * 100}% - 1.5px)`,
        width: `calc(${block.bbox.width * 100}% + 5px)`,
        height: hasTranslation ? `${fittedStyle.heightPx}px` : `${boxHeightPx}px`,
        backgroundColor: hasTranslation ? bgColor : 'transparent',
        zIndex: isHovered || isActive ? 12 : 2,
        boxShadow: isActive
          ? '0 0 0 1.5px var(--accent), 0 4px 14px rgba(0,0,0,0.08)'
          : isHovered
            ? '0 0 0 1px var(--accent-ring)'
            : 'none',
      }}
    >
      {/* Translating shimmer overlay */}
      {isPending && !hasTranslation && (
        <div
          className="bifolio-shimmer h-full w-full rounded-[3px]"
          style={{ opacity: 0.92 }}
        />
      )}

      {/* Error state overlay */}
      {isError && !hasTranslation && (
        <div
          className="flex h-full w-full items-center justify-between gap-2 rounded-[3px] border border-red-400/50 px-2 text-[10px] text-red-700 dark:text-red-300"
          style={{ backgroundColor: bgColor }}
        >
          <span className="truncate">翻譯失敗：{state?.error || '請重試'}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRetranslate();
            }}
            className="shrink-0 rounded bg-red-500/15 px-1.5 py-0.5 font-medium hover:bg-red-500/25"
          >
            重試
          </button>
        </div>
      )}

      {/* Translated text content with exact anti-overflow fitted sizing */}
      {hasTranslation && (
        <div
          ref={contentRef}
          className="h-full w-full overflow-hidden break-words px-[2px] py-[0.5px]"
          style={{
            color: '#171715',
            fontSize: `${fittedStyle.fontSize.toFixed(2)}px`,
            lineHeight: fittedStyle.lineHeight,
            fontWeight: isTitle ? 700 : isHeading || block.isBold ? 600 : 400,
            fontStyle: isCaption && block.isItalic ? 'italic' : 'normal',
            textAlign:
              block.textAlign === 'center'
                ? 'center'
                : isCaption || isTitle || isHeading
                  ? 'left'
                  : 'justify',
            textIndent:
              !isTitle && !isHeading && !isCaption && block.indentRatio > 0.03
                ? `${Math.min(2, block.indentRatio * 12).toFixed(1)}em`
                : undefined,
            letterSpacing: isTitle ? '0.01em' : '0.005em',
            opacity: isPending ? 0.55 : 1,
          }}
        >
          {isFootnote ? <span className="opacity-85">{translatedText}</span> : translatedText}
        </div>
      )}

      {/* Subtle bottom fade + expand indicator if an ultra-dense block still clips */}
      {hasTranslation && fittedStyle.clipped && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpand(translatedText!);
          }}
          title="檢視完整段落"
          className="absolute bottom-0 right-0 flex items-center gap-0.5 rounded-tl bg-[var(--bg-surface)]/95 px-1.5 py-0.5 text-[9px] font-medium text-[var(--accent)] shadow-sm"
        >
          <Maximize2 className="h-2.5 w-2.5" />
          展開
        </button>
      )}

      {/* Floating micro-toolbar on hover */}
      {hasTranslation && (isHovered || isActive) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute -top-7 right-0 z-[15] flex items-center gap-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-1 py-0.5 shadow-md backdrop-blur-md"
        >
          <button
            type="button"
            onClick={onRetranslate}
            title="重新翻譯此段落"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3 w-3 ${isPending ? 'animate-spin' : ''}`} />
            <span>重譯</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            title="複製譯文"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => onAddNote(translatedText)}
            title="針對此段落記筆記"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <MessageSquarePlus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onExpand(translatedText!)}
            title="放大對照檢視"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
