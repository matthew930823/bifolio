'use client';

import { useState } from 'react';
import { Check, Copy, Eye, MessageSquarePlus, RefreshCw } from 'lucide-react';
import type {
  AnnotationRecord,
  BlockTranslationState,
  HighlightColor,
  LayoutBlock,
  NormalizedBox,
  PageLayout,
} from '@/types';

const REFLOW_HIGHLIGHT_DOT: Record<HighlightColor, string> = {
  amber: '#facc15',
  mint: '#34d399',
  sky: '#38bdf8',
  rose: '#fb7185',
};

interface ReflowPageViewProps {
  pageNumber: number;
  layout?: PageLayout;
  translations: Map<string, BlockTranslationState>;
  annotations: AnnotationRecord[];
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  fontScale: number;
  onSelectBlock: (block: LayoutBlock) => void;
  onHoverBlock: (blockId: string | null) => void;
  onRetranslateBlock: (block: LayoutBlock) => void;
  onRetranslatePage: (pageNumber: number) => void;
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

export function ReflowPageView({
  pageNumber,
  layout,
  translations,
  annotations,
  activeBlockId,
  hoveredBlockId,
  fontScale,
  onSelectBlock,
  onHoverBlock,
  onRetranslateBlock,
  onRetranslatePage,
  onAddNoteFromBlock,
  onTextSelection,
}: ReflowPageViewProps) {
  const [revealedOriginals, setRevealedOriginals] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const blocks = layout?.blocks.filter((b) => b.translatable) ?? [];

  const toggleOriginal = (id: string) => {
    setRevealedOriginals((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1400);
  };

  const handleBlockMouseUp = (block: LayoutBlock) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2) return;
    const range = sel.getRangeAt(0);
    const bounding = range.getBoundingClientRect();

    onTextSelection({
      pageNumber,
      side: 'translated',
      blockId: block.id,
      text,
      context: block.text,
      rects: [],
      anchorX: bounding.left + bounding.width / 2,
      anchorY: bounding.top,
    });
  };

  return (
    <article
      data-page-number={pageNumber}
      className="mx-auto mb-6 w-full max-w-[680px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-7 py-6 transition-colors sm:px-10 sm:py-8"
      style={{ boxShadow: 'var(--page-shadow)' }}
    >
      {/* Page Divider Header */}
      <div className="mb-5 flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono-code text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Page {pageNumber}
          </span>
          {layout?.isTwoColumn && (
            <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
              雙欄重排
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRetranslatePage(pageNumber)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <RefreshCw className="h-3 w-3" />
          重譯本頁
        </button>
      </div>

      {!layout ? (
        <div className="space-y-3 py-6">
          <div className="bifolio-shimmer h-5 w-2/3 rounded" />
          <div className="bifolio-shimmer h-16 w-full rounded" />
          <div className="bifolio-shimmer h-16 w-11/12 rounded" />
        </div>
      ) : blocks.length === 0 ? (
        <p className="py-6 text-center text-xs text-[var(--text-muted)]">
          本頁主要為圖表、公式或參考文獻，無需翻譯正文。
        </p>
      ) : (
        <div className="space-y-4">
          {blocks.map((block) => {
            const state = translations.get(block.id);
            const isActive = activeBlockId === block.id;
            const isHovered = hoveredBlockId === block.id;
            const isPending = state?.status === 'pending';
            const showOrig = revealedOriginals.has(block.id);
            const text = state?.text;
            const blockAnns = annotations.filter((a) => a.blockId === block.id);

            return (
              <div
                key={block.id}
                data-block-id={block.id}
                onMouseUp={() => handleBlockMouseUp(block)}
                onClick={() => {
                  const sel = window.getSelection();
                  if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
                  onSelectBlock(block);
                }}
                onMouseEnter={() => onHoverBlock(block.id)}
                onMouseLeave={() => onHoverBlock(null)}
                className="group relative -mx-3 cursor-text select-text rounded-lg px-3 py-2 transition-colors"
                style={{
                  backgroundColor: isActive
                    ? 'var(--accent-soft)'
                    : isHovered
                      ? 'var(--bg-elevated)'
                      : 'transparent',
                  boxShadow: isActive
                    ? 'inset 2.5px 0 0 var(--accent)'
                    : blockAnns.length > 0
                      ? `inset 2.5px 0 0 ${REFLOW_HIGHLIGHT_DOT[blockAnns[blockAnns.length - 1].color]}`
                      : 'none',
                }}
              >
                {/* Hover Actions */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-2 top-1.5 flex items-center gap-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                >
                  <button
                    type="button"
                    onClick={() => toggleOriginal(block.id)}
                    title="顯示 / 隱藏原文"
                    className={`rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] ${
                      showOrig ? 'text-[var(--accent)]' : ''
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRetranslateBlock(block)}
                    title="重新翻譯此段"
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
                  </button>
                  {text && (
                    <button
                      type="button"
                      onClick={() => handleCopy(block.id, text)}
                      title="複製譯文"
                      className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      {copiedId === block.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddNoteFromBlock(block, text)}
                    title="記筆記"
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Translated Body */}
                {isPending && !text ? (
                  <div className="space-y-2 py-1">
                    <div className="bifolio-shimmer h-3.5 w-full rounded" />
                    <div className="bifolio-shimmer h-3.5 w-5/6 rounded" />
                  </div>
                ) : state?.status === 'error' && !text ? (
                  <div className="flex items-center justify-between rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    <span>翻譯失敗：{state.error}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRetranslateBlock(block);
                      }}
                      className="font-medium underline"
                    >
                      重試
                    </button>
                  </div>
                ) : block.kind === 'title' ? (
                  <h1
                    className="font-editorial font-semibold leading-snug tracking-tight text-[var(--text-primary)]"
                    style={{ fontSize: `${1.45 * fontScale}rem` }}
                  >
                    {text || block.text}
                  </h1>
                ) : block.kind === 'heading' ? (
                  <h2
                    className="font-editorial pt-2 font-semibold leading-snug text-[var(--text-primary)]"
                    style={{ fontSize: `${1.12 * fontScale}rem` }}
                  >
                    {text || block.text}
                  </h2>
                ) : block.kind === 'caption' ? (
                  <p
                    className="rounded-md border-l-2 border-[var(--accent)] bg-[var(--bg-elevated)] px-3 py-2 leading-relaxed text-[var(--text-secondary)]"
                    style={{ fontSize: `${0.875 * fontScale}rem` }}
                  >
                    {text || block.text}
                  </p>
                ) : (
                  <p
                    className={`leading-[1.82] text-[var(--text-primary)] ${
                      isPending ? 'opacity-60' : ''
                    }`}
                    style={{ fontSize: `${0.96 * fontScale}rem` }}
                  >
                    {text || (
                      <span className="text-[var(--text-muted)]">{block.text}</span>
                    )}
                  </p>
                )}

                {/* Collapsible Original Text Peek */}
                {showOrig && (
                  <div className="mt-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {block.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
