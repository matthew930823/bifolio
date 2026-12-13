'use client';

import { useState } from 'react';
import { BookMarked, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { GlossaryEntry } from '@/types';
import { STARTER_AI_GLOSSARY } from '@/lib/translation/glossary';

interface GlossaryDrawerProps {
  open: boolean;
  entries: GlossaryEntry[];
  onClose: () => void;
  onAdd: (entry: Omit<GlossaryEntry, 'id' | 'createdAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRetranslateCurrentPage?: () => void;
}

export function GlossaryDrawer({
  open,
  entries,
  onClose,
  onAdd,
  onDelete,
  onRetranslateCurrentPage,
}: GlossaryDrawerProps) {
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [mode, setMode] = useState<'keep' | 'translate'>('keep');
  const [caseSensitive, setCaseSensitive] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSource = source.trim();
    if (!cleanSource) return;

    await onAdd({
      source: cleanSource,
      target: mode === 'keep' ? cleanSource : target.trim() || cleanSource,
      mode,
      caseSensitive,
    });
    setSource('');
    setTarget('');
  };

  const handleLoadStarter = async () => {
    const existing = new Set(entries.map((e) => e.source.toLowerCase()));
    for (const item of STARTER_AI_GLOSSARY) {
      if (!existing.has(item.source.toLowerCase())) {
        await onAdd(item);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex justify-end bg-black/25 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[390px] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">學術術語庫 (Glossary)</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                鎖定專有名詞保留原文或固定譯名，免費與 AI 引擎皆生效
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉術語庫"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('keep')}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'keep'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              保留原文不翻譯
            </button>
            <button
              type="button"
              onClick={() => setMode('translate')}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'translate'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              固定指定譯名
            </button>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="原文術語（例如 RAG、KV Cache、Attention）"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            {mode === 'translate' && (
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="指定譯名（例如 檢索增強生成 (RAG)）"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            )}
          </div>

          <div className="flex items-center justify-between">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                className="rounded accent-[var(--accent)]"
              />
              區分大小寫
            </label>
            <button
              type="submit"
              disabled={!source.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              新增規則
            </button>
          </div>
        </form>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto p-4">
          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-8 text-center">
              <Sparkles className="mb-2 h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-xs font-medium text-[var(--text-primary)]">尚未建立學術術語規則</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                建立術語後，翻譯時將精準保留英文專有名詞或統一譯名，讓整篇論文讀起來更一致。
              </p>
              <button
                type="button"
                onClick={handleLoadStarter}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                一鍵載入 AI / CS 常用術語範本
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  共 {entries.length} 條規則
                </span>
                <button
                  type="button"
                  onClick={handleLoadStarter}
                  className="text-[11px] text-[var(--accent)] hover:underline"
                >
                  + 補充 AI/CS 常用詞
                </button>
              </div>
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono-code text-xs font-medium text-[var(--text-primary)]">
                        {entry.source}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">→</span>
                      <span className="truncate text-xs text-[var(--accent)]">
                        {entry.mode === 'keep' ? '保留原文' : entry.target}
                      </span>
                    </div>
                    {entry.caseSensitive && (
                      <span className="text-[10px] text-[var(--text-muted)]">區分大小寫</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    aria-label={`刪除 ${entry.source}`}
                    className="rounded p-1 text-[var(--text-muted)] opacity-60 hover:bg-[var(--bg-hover)] hover:text-red-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {onRetranslateCurrentPage && entries.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <button
              type="button"
              onClick={() => {
                onRetranslateCurrentPage();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              套用最新術語並重譯目前頁面
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
