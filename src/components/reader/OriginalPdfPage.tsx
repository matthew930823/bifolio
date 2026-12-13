'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { AnnotationRecord, HighlightColor, LayoutBlock, NormalizedBox, PageLayout } from '@/types';
import { getPdfJs } from '@/lib/pdf/pdfLoader';

interface OriginalPdfPageProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  aspectRatio: number;
  shouldRender: boolean;
  layout?: PageLayout;
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  annotations: AnnotationRecord[];
  onSelectBlock: (block: LayoutBlock) => void;
  onHoverBlock: (blockId: string | null) => void;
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

const HIGHLIGHT_SOLID: Record<HighlightColor, string> = {
  amber: 'var(--hl-solid-amber)',
  mint: 'var(--hl-solid-mint)',
  sky: 'var(--hl-solid-sky)',
  rose: 'var(--hl-solid-rose)',
};

export function OriginalPdfPage({
  doc,
  pageNumber,
  width,
  aspectRatio,
  shouldRender,
  layout,
  activeBlockId,
  hoveredBlockId,
  annotations,
  onSelectBlock,
  onHoverBlock,
  onTextSelection,
}: OriginalPdfPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);

  const height = Math.round(width / (aspectRatio || 0.772));

  useEffect(() => {
    if (!shouldRender) {
      setRendered(false);
      return;
    }

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        const scale = width / baseVp.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(viewport.width * dpr);
        canvas.height = Math.round(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
        if (cancelled) return;

        // Render interactive selectable text layer
        const textLayerDiv = textLayerRef.current;
        if (textLayerDiv) {
          textLayerDiv.innerHTML = '';
          textLayerDiv.style.setProperty('--scale-factor', String(scale));
          textLayerDiv.style.setProperty('--total-scale-factor', String(scale));
          const pdfjs = await getPdfJs();
          if (cancelled) return;
          const textContent = await page.getTextContent();
          if (cancelled) return;

          if (typeof pdfjs.TextLayer === 'function') {
            const tl = new pdfjs.TextLayer({
              textContentSource: textContent,
              container: textLayerDiv,
              viewport,
            });
            await tl.render();
          }
        }

        if (!cancelled) {
          setRendered(true);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          console.error(`Failed to render original page ${pageNumber}:`, err);
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancel errors
      }
    };
  }, [doc, pageNumber, width, shouldRender]);

  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2) return;

    const container = containerRef.current;
    if (!container) return;

    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width === 0 || containerRect.height === 0) return;

    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1 && r.height > 1
    );
    if (clientRects.length === 0) return;

    const normalizedRects: NormalizedBox[] = clientRects.map((r) => ({
      x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
      y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
      width: Math.min(1, r.width / containerRect.width),
      height: Math.min(1, r.height / containerRect.height),
    }));

    const bounding = range.getBoundingClientRect();
    // Find nearest block text as contextual hint for AI explanation
    const midY = (bounding.top + bounding.height / 2 - containerRect.top) / containerRect.height;
    const midX = (bounding.left + bounding.width / 2 - containerRect.left) / containerRect.width;
    const matchingBlock = layout?.blocks.find(
      (b) =>
        midX >= b.bbox.x - 0.02 &&
        midX <= b.bbox.x + b.bbox.width + 0.02 &&
        midY >= b.bbox.y - 0.02 &&
        midY <= b.bbox.y + b.bbox.height + 0.02
    );

    onTextSelection({
      pageNumber,
      side: 'original',
      blockId: matchingBlock?.id,
      text,
      context: matchingBlock?.text,
      rects: normalizedRects,
      anchorX: bounding.left + bounding.width / 2,
      anchorY: bounding.top,
    });
  };

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only trigger block sync if user didn't drag-select text
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    if (!layout || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    const hit = layout.blocks.find(
      (b) =>
        b.translatable &&
        nx >= b.bbox.x - 0.006 &&
        nx <= b.bbox.x + b.bbox.width + 0.006 &&
        ny >= b.bbox.y - 0.004 &&
        ny <= b.bbox.y + b.bbox.height + 0.004
    );

    if (hit) {
      onSelectBlock(hit);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!layout || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    const hit = layout.blocks.find(
      (b) =>
        b.translatable &&
        nx >= b.bbox.x - 0.004 &&
        nx <= b.bbox.x + b.bbox.width + 0.004 &&
        ny >= b.bbox.y - 0.003 &&
        ny <= b.bbox.y + b.bbox.height + 0.003
    );

    const nextId = hit?.id ?? null;
    if (nextId !== hoveredBlockId) {
      onHoverBlock(nextId);
    }
  };

  const translatableBlocks = layout?.blocks.filter((b) => b.translatable) ?? [];

  return (
    <div
      data-page-number={pageNumber}
      className="relative mx-auto mb-5 select-none"
      style={{ width, height }}
    >
      <div
        ref={containerRef}
        onMouseUp={handleMouseUp}
        onClick={handleContainerClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => onHoverBlock(null)}
        className="relative h-full w-full overflow-hidden rounded-[6px] bg-white transition-shadow"
        style={{ boxShadow: 'var(--page-shadow)' }}
      >
        {/* Base PDF Canvas */}
        <canvas
          ref={canvasRef}
          className="bifolio-pdf-surface block h-full w-full"
        />

        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
            載入第 {pageNumber} 頁...
          </div>
        )}

        {/* Saved highlight strokes (non-stacking composite layer so ink never gets drowned) */}
        <div className="bifolio-highlight-layer z-[1]">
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
                  backgroundColor: HIGHLIGHT_SOLID[ann.color],
                }}
              />
            ))
          )}
        </div>

        {/* Synchronized block visual indicator (hovered / active) */}
        <div className="pointer-events-none absolute inset-0 z-[1]">
          {translatableBlocks.map((block) => {
            const isActive = activeBlockId === block.id;
            const isHovered = hoveredBlockId === block.id;
            if (!isActive && !isHovered) return null;

            return (
              <div
                key={block.id}
                data-block-id={block.id}
                className="absolute rounded-[4px] transition-all duration-150"
                style={{
                  left: `calc(${block.bbox.x * 100}% - 4px)`,
                  top: `calc(${block.bbox.y * 100}% - 2px)`,
                  width: `calc(${block.bbox.width * 100}% + 8px)`,
                  height: `calc(${block.bbox.height * 100}% + 4px)`,
                  backgroundColor: isActive
                    ? 'var(--accent-soft)'
                    : 'color-mix(in srgb, var(--accent-soft) 55%, transparent)',
                  outline: isActive
                    ? '1.5px solid var(--accent-ring)'
                    : '1px dashed var(--accent-ring)',
                }}
              />
            );
          })}
        </div>

        {/* Interactive selectable PDF.js Text Layer */}
        <div ref={textLayerRef} className="bifolio-text-layer" />

        {/* Subtle page badge */}
        <div className="pointer-events-none absolute bottom-2 right-2.5 z-[3] rounded-full bg-[var(--bg-surface)]/80 px-2 py-0.5 font-mono-code text-[10px] text-[var(--text-muted)] backdrop-blur-sm">
          {pageNumber}
        </div>
      </div>
    </div>
  );
}
