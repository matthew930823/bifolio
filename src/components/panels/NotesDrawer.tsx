'use client';

import { useState } from 'react';
import {
  Check,
  Download,
  FileText,
  Highlighter,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { AnnotationRecord, HighlightColor } from '@/types';

interface NotesDrawerProps {
  open: boolean;
  annotations: AnnotationRecord[];
  onClose: () => void;
  onJumpToPage: (pageNumber: number) => void;
  onUpdateNote: (annotation: AnnotationRecord, nextNote: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onExportNotesMarkdown: () => void;
  onExportBilingualMarkdown: () => void;
}

const COLOR_DOT: Record<HighlightColor, { bg: string; label: string }> = {
  amber: { bg: '#facc15', label: '重點' },
  mint: { bg: '#34d399', label: '方法' },
  sky: { bg: '#38bdf8', label: '概念' },
  rose: { bg: '#fb7185', label: '疑問' },
};

export function NotesDrawer({
  open,
  annotations,
  onClose,
  onJumpToPage,
  onUpdateNote,
  onDelete,
  onExportNotesMarkdown,
  onExportBilingualMarkdown,
}: NotesDrawerProps) {
  const [filterColor, setFilterColor] = useState<HighlightColor | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');

  if (!open) return null;

  const filtered =
    filterColor === 'all'
      ? annotations
      : annotations.filter((a) => a.color === filterColor);

  const startEdit = (ann: AnnotationRecord) => {
    setEditingId(ann.id);
    setDraftNote(ann.note);
  };

  const commitEdit = async (ann: AnnotationRecord) => {
    await onUpdateNote(ann, draftNote.trim());
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-[65] flex justify-end bg-black/25 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[410px] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Highlighter className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                重點標記與閱讀筆記
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                共 {annotations.length} 則標記 · 支援匯出至 Obsidian / Notion
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉筆記抽屜"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Color Filter Pills */}
        <div className="flex items-center gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setFilterColor('all')}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              filterColor === 'all'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            全部
          </button>
          {(Object.keys(COLOR_DOT) as HighlightColor[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setFilterColor(c)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                filterColor === c
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: COLOR_DOT[c].bg }}
              />
              {COLOR_DOT[c].label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] px-5 py-10 text-center">
              <Highlighter className="mb-2 h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-xs font-medium text-[var(--text-primary)]">尚無重點標記</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                在左側原文 PDF 反白任意文字即可螢光劃線或記錄想法，或點擊右側譯文段落的筆記圖示。
              </p>
            </div>
          ) : (
            filtered.map((ann) => (
              <div
                key={ann.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToPage(ann.pageNumber);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-code text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: COLOR_DOT[ann.color].bg }}
                    />
                    Page {ann.pageNumber} · {ann.side === 'translated' ? '譯文' : '原文'}
                  </button>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => startEdit(ann)}
                      title="編輯筆記"
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(ann.id)}
                      title="刪除標記"
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <blockquote
                  className="border-l-2 pl-2.5 text-xs leading-relaxed text-[var(--text-secondary)]"
                  style={{ borderColor: COLOR_DOT[ann.color].bg }}
                >
                  {ann.quote}
                </blockquote>

                {ann.translation && (
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)] opacity-85">
                    {ann.translation}
                  </p>
                )}

                {editingId === ann.id ? (
                  <div className="mt-2.5 space-y-2">
                    <textarea
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      rows={3}
                      autoFocus
                      className="w-full resize-none rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEdit(ann)}
                        className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        <Check className="h-3 w-3" />
                        儲存
                      </button>
                    </div>
                  </div>
                ) : (
                  ann.note && (
                    <div className="mt-2 rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
                      {ann.note}
                    </div>
                  )
                )}
              </div>
            ))
          )}
        </div>

        {/* Sticky Markdown Export Footer */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">匯出至 Obsidian / Notion</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportNotesMarkdown}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
              匯出筆記 .md
            </button>
            <button
              type="button"
              onClick={onExportBilingualMarkdown}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <FileText className="h-3.5 w-3.5" />
              匯出雙語稿 .md
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
