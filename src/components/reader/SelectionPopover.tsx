'use client';

import { useState } from 'react';
import {
  BookMarked,
  Check,
  Copy,
  Languages,
  Loader2,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  GlossaryEntry,
  HighlightColor,
  NormalizedBox,
  ReaderSettings,
} from '@/types';
import { requestAcademicExplain } from '@/lib/translation/client';
import type { ExplainResponsePayload } from '@/lib/translation/providers';

export interface ActiveSelectionInfo {
  pageNumber: number;
  side: 'original' | 'translated';
  blockId?: string;
  text: string;
  context?: string;
  rects: NormalizedBox[];
  anchorX: number;
  anchorY: number;
}

interface SelectionPopoverProps {
  selection: ActiveSelectionInfo;
  settings: ReaderSettings;
  glossary: GlossaryEntry[];
  onClose: () => void;
  onSaveAnnotation: (payload: {
    pageNumber: number;
    side: 'original' | 'translated';
    blockId?: string;
    quote: string;
    translation?: string;
    note: string;
    color: HighlightColor;
    rects: NormalizedBox[];
  }) => void;
  onAddGlossaryTerm: (source: string, target: string) => void;
}

const SWATCHES: Array<{ color: HighlightColor; bg: string; label: string }> = [
  { color: 'amber', bg: '#facc15', label: '重點標記' },
  { color: 'mint', bg: '#34d399', label: '方法 / 靈感' },
  { color: 'sky', bg: '#38bdf8', label: '概念 / 術語' },
  { color: 'rose', bg: '#fb7185', label: '疑問 / 待查' },
];

export function SelectionPopover({
  selection,
  settings,
  glossary,
  onClose,
  onSaveAnnotation,
  onAddGlossaryTerm,
}: SelectionPopoverProps) {
  const [mode, setMode] = useState<'bar' | 'explain' | 'note'>('bar');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExplainResponsePayload | null>(null);
  const [noteText, setNoteText] = useState('');
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('amber');
  const [copied, setCopied] = useState(false);
  const [savedGlossary, setSavedGlossary] = useState(false);

  const clampedLeft = Math.max(
    180,
    Math.min(typeof window !== 'undefined' ? window.innerWidth - 200 : 600, selection.anchorX)
  );
  const showBelow = selection.anchorY < 260;
  const topPx = showBelow ? selection.anchorY + 34 : selection.anchorY - 12;

  const runTranslateOrExplain = async () => {
    setMode('explain');
    if (result) return;
    setLoading(true);
    setError(null);
    try {
      const res = await requestAcademicExplain({
        text: selection.text,
        context: selection.context,
        settings,
        glossary,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '查詢失敗');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickHighlight = (color: HighlightColor) => {
    onSaveAnnotation({
      pageNumber: selection.pageNumber,
      side: selection.side,
      blockId: selection.blockId,
      quote: selection.text,
      translation: result?.translation,
      note: '',
      color,
      rects: selection.rects,
    });
    window.getSelection()?.removeAllRanges();
    onClose();
  };

  const handleSaveNote = () => {
    onSaveAnnotation({
      pageNumber: selection.pageNumber,
      side: selection.side,
      blockId: selection.blockId,
      quote: selection.text,
      translation: result?.translation,
      note: noteText.trim(),
      color: selectedColor,
      rects: selection.rects,
    });
    window.getSelection()?.removeAllRanges();
    onClose();
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(selection.text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-[60] -translate-x-1/2"
      style={{
        left: `${clampedLeft}px`,
        top: `${topPx}px`,
        transform: showBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
      }}
    >
      {mode === 'bar' ? (
        <div className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-2 py-1.5 shadow-xl backdrop-blur-md">
          <button
            type="button"
            onClick={runTranslateOrExplain}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Languages className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{selection.side === 'translated' ? '概念解析' : '查譯 / 解析'}</span>
          </button>

          <div className="mx-0.5 h-4 w-[1px] bg-[var(--border-hairline)]" />

          <div className="flex items-center gap-1 px-1">
            {SWATCHES.map((s) => (
              <button
                key={s.color}
                type="button"
                title={s.label}
                onClick={() => handleQuickHighlight(s.color)}
                className="h-4 w-4 rounded-full border border-black/15 transition-transform hover:scale-125"
                style={{ backgroundColor: s.bg }}
              />
            ))}
          </div>

          <div className="mx-0.5 h-4 w-[1px] bg-[var(--border-hairline)]" />

          <button
            type="button"
            onClick={() => setMode('note')}
            title="新增閱讀筆記"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>筆記</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            title="複製原文"
            className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="w-[360px] max-w-[92vw] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              {mode === 'explain' ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>即時翻譯與概念解析</span>
                </>
              ) : (
                <>
                  <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>新增重點筆記 · Page {selection.pageNumber}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quoted source excerpt */}
          <div className="mb-3 max-h-16 overflow-y-auto rounded-md border-l-2 border-[var(--accent)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
            {selection.text}
          </div>

          {mode === 'explain' ? (
            <div className="space-y-3">
              {loading && (
                <div className="flex items-center gap-2 py-4 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                  正在翻譯與分析語境...
                </div>
              )}

              {error && (
                <div className="rounded-md bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              {result && (
                <>
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">譯文</div>
                    <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                      {result.translation}
                    </p>
                  </div>

                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">
                      {result.usedLlm ? '學術白話解析' : '說明'}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {result.explanation}
                    </p>
                  </div>

                  {result.keyTerms.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">關鍵術語</div>
                      <div className="flex flex-wrap gap-1.5">
                        {result.keyTerms.map((kt, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
                          >
                            <strong>{kt.term}</strong>：{kt.meaning}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
                    {selection.text.length <= 42 ? (
                      <button
                        type="button"
                        disabled={savedGlossary}
                        onClick={() => {
                          onAddGlossaryTerm(selection.text, result.translation);
                          setSavedGlossary(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-60"
                      >
                        <BookMarked className="h-3.5 w-3.5" />
                        <span>{savedGlossary ? '已加入術語庫' : '加入術語庫'}</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={() => setMode('note')}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      存成筆記
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">標記顏色：</span>
                {SWATCHES.map((s) => (
                  <button
                    key={s.color}
                    type="button"
                    title={s.label}
                    onClick={() => setSelectedColor(s.color)}
                    className={`h-5 w-5 rounded-full border transition-transform ${
                      selectedColor === s.color
                        ? 'scale-110 border-[var(--text-primary)] ring-2 ring-[var(--accent-ring)]'
                        : 'border-black/15'
                    }`}
                    style={{ backgroundColor: s.bg }}
                  />
                ))}
              </div>

              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                rows={3}
                autoFocus
                placeholder="寫下你的想法、疑問或重點摘要（可留白僅保留螢光劃記）..."
                className="w-full resize-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveNote}
                  className="rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  儲存標記
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
