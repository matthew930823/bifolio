'use client';

import { useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileUp,
  Globe,
  Loader2,
  Moon,
  Settings2,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type { PaperRecord, ThemeId } from '@/types';
import { BrandLogo } from '@/components/ui/BrandLogo';

interface LibraryViewProps {
  papers: PaperRecord[];
  theme: ThemeId;
  importing: boolean;
  importStatus: string | null;
  importError: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onImportArxiv: (input: string) => Promise<void>;
  onOpenPaper: (paper: PaperRecord) => void;
  onDeletePaper: (paperId: string) => Promise<void>;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

const SAMPLE_ARXIV = [
  { id: '2502.14802', label: 'From RAG to Memory (HippoRAG 2)' },
  { id: '1706.03762', label: 'Attention Is All You Need' },
];

export function LibraryView({
  papers,
  theme,
  importing,
  importStatus,
  importError,
  onUploadFile,
  onImportArxiv,
  onOpenPaper,
  onDeletePaper,
  onCycleTheme,
  onOpenSettings,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [arxivInput, setArxivInput] = useState('');

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = Array.from(e.dataTransfer.files).find(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (file) {
      await onUploadFile(file);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadFile(file);
      e.target.value = '';
    }
  };

  const handleArxivSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arxivInput.trim() || importing) return;
    await onImportArxiv(arxivInput.trim());
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Minimal Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={26} />
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-lg font-semibold tracking-tight">Bifolio</span>
              <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
                原排版雙語學術論文閱讀器
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCycleTheme}
              title="切換閱讀主題（雪白 / 暖紙 / 深墨）"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {theme === 'paper-light' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : theme === 'warm-sepia' ? (
                <BookOpen className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {theme === 'paper-light' ? '雪白紙感' : theme === 'warm-sepia' ? '護眼暖紙' : '深夜專注'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>翻譯設定</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
        {/* Hero Headline */}
        <section className="mx-auto mb-9 max-w-2xl text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
            <Sparkles className="h-3 w-3 text-[var(--accent)]" />
            保留原論文排版 · 免設定開箱即譯 · 支援 BYOK AI 精譯
          </div>
          <h1 className="font-editorial text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[40px] sm:leading-[1.18]">
            左右並排，如母語般精讀每一篇論文
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
            左側呈現高解析原版 PDF，右側原位替換為繁中譯文——完整保留雙欄結構、圖表、表格與數學公式，點擊段落雙向定位。
          </p>
        </section>

        {/* Unified Ingestion Card: Drag & Drop PDF + arXiv URL */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mx-auto max-w-2xl rounded-2xl border bg-[var(--bg-surface)] p-6 transition-all sm:p-7 ${
            dragging
              ? 'border-[var(--accent)] ring-4 ring-[var(--accent-soft)]'
              : 'border-[var(--border-hairline)]'
          }`}
          style={{ boxShadow: 'var(--page-shadow)' }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Dropzone Button */}
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className={`group flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
              dragging
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50'
            }`}
          >
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent)] shadow-sm ring-1 ring-[var(--border-hairline)] transition-transform group-hover:-translate-y-0.5">
              {importing ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {importing ? importStatus || '正在載入論文...' : '拖曳 PDF 論文至此，或點擊選擇檔案'}
            </div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              檔案僅保留於您的瀏覽器本機，支援自動解析雙欄與本地快取
            </div>
          </button>

          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-[1px] flex-1 bg-[var(--border-hairline)]" />
            <span className="text-[11px] font-medium text-[var(--text-muted)]">或直接匯入 arXiv</span>
            <div className="h-[1px] flex-1 bg-[var(--border-hairline)]" />
          </div>

          {/* arXiv Import Form */}
          <form onSubmit={handleArxivSubmit} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={arxivInput}
                onChange={(e) => setArxivInput(e.target.value)}
                disabled={importing}
                placeholder="貼上 arXiv 連結或編號，例如 2502.14802"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={importing || !arxivInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              <span>匯入閱讀</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>

          {/* Quick-Try Sample arXiv Pills */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>快速體驗：</span>
            {SAMPLE_ARXIV.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={importing}
                onClick={() => onImportArxiv(sample.id)}
                className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
              >
                {sample.label}
              </button>
            ))}
          </div>

          {importError && (
            <div className="mt-3 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {importError}
            </div>
          )}
        </section>

        {/* Local Paper Shelf */}
        {papers.length > 0 && (
          <section className="mt-12">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                近期閱讀書架（{papers.length}）
              </h2>
              <span className="text-xs text-[var(--text-muted)]">自動記憶閱讀頁碼與已翻譯快取</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {papers.map((paper) => {
                const progress = Math.min(
                  100,
                  Math.round((paper.currentPage / Math.max(1, paper.pageCount)) * 100)
                );
                return (
                  <div
                    key={paper.id}
                    onClick={() => onOpenPaper(paper)}
                    className="group relative flex cursor-pointer gap-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 transition-all hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
                    style={{ boxShadow: 'var(--page-shadow)' }}
                  >
                    {/* First-page thumbnail */}
                    <div className="h-24 w-[70px] shrink-0 overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                      {paper.thumbnailDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={paper.thumbnailDataUrl}
                          alt={paper.title}
                          className="bifolio-pdf-surface h-full w-full object-cover object-top"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-[var(--text-muted)]">
                          PDF
                        </div>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="mb-1 flex items-center gap-1.5">
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-code text-[10px] text-[var(--text-secondary)]">
                            {paper.source === 'arxiv' ? `arXiv:${paper.arxivId}` : 'PDF'}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {formatRelativeTime(paper.lastOpenedAt)}
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                          {paper.title}
                        </h3>
                        {paper.authors && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                            {paper.authors}
                          </p>
                        )}
                      </div>

                      <div className="mt-2">
                        <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                          <span>
                            第 {paper.currentPage} / {paper.pageCount} 頁
                          </span>
                          <span>{progress}%</span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Hover Delete */}
                    <button
                      type="button"
                      title="從書架移除"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePaper(paper.id);
                      }}
                      className="absolute right-2 top-2 rounded-md p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-hover)] hover:text-red-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '剛剛';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分鐘前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小時前`;
  return `${Math.floor(diffSec / 86400)} 天前`;
}
