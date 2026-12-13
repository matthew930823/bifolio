'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_READER_SETTINGS,
  type GlossaryEntry,
  type PaperRecord,
  type ReaderSettings,
  type ThemeId,
} from '@/types';
import {
  deleteGlossaryEntry,
  deletePaper,
  getPaperBlob,
  listGlossary,
  listPapers,
  loadSettings,
  saveGlossaryEntry,
  savePaperWithBlob,
  saveSettings,
  updatePaperMeta,
} from '@/lib/storage/db';
import {
  extractPdfMetadata,
  generatePageThumbnail,
  hashArrayBuffer,
  loadPdfDocument,
} from '@/lib/pdf/pdfLoader';
import { parseArxivId } from '@/lib/arxiv';
import { LibraryView } from '@/components/library/LibraryView';
import { ReaderWorkspace } from '@/components/reader/ReaderWorkspace';
import { SettingsModal } from '@/components/panels/SettingsModal';

const THEME_CYCLE: ThemeId[] = ['paper-light', 'warm-sepia', 'dark-ink'];
const GLOSSARY_SEEDED_KEY = 'bifolio:glossary-seeded:v1';

const DEFAULT_FIRST_RUN_GLOSSARY: Array<Omit<GlossaryEntry, 'id' | 'createdAt'>> = [
  { source: 'LLM', target: 'LLM', mode: 'keep', caseSensitive: true, note: 'Large Language Model' },
  { source: 'LLMs', target: 'LLMs', mode: 'keep', caseSensitive: true, note: 'Large Language Models' },
  { source: 'RAG', target: 'RAG', mode: 'keep', caseSensitive: true, note: 'Retrieval-Augmented Generation' },
  { source: 'Transformer', target: 'Transformer', mode: 'keep', caseSensitive: false },
];

export function BifolioApp() {
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);

  const [activePaper, setActivePaper] = useState<PaperRecord | null>(null);
  const [activeBuffer, setActiveBuffer] = useState<ArrayBuffer | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Hydrate persisted settings, papers, and glossary on mount
  useEffect(() => {
    const initial = loadSettings();
    setSettings(initial);
    document.documentElement.setAttribute('data-theme', initial.theme);

    Promise.all([listPapers(), listGlossary()])
      .then(async ([savedPapers, savedGlossary]) => {
        setPapers(savedPapers);
        if (savedGlossary.length === 0 && !window.localStorage.getItem(GLOSSARY_SEEDED_KEY)) {
          window.localStorage.setItem(GLOSSARY_SEEDED_KEY, '1');
          const now = Date.now();
          const seeded: GlossaryEntry[] = DEFAULT_FIRST_RUN_GLOSSARY.map((item, idx) => ({
            ...item,
            id: `gl-seed-${idx}-${now}`,
            createdAt: now - idx,
          }));
          await Promise.all(seeded.map((entry) => saveGlossaryEntry(entry)));
          setGlossary(seeded);
        } else {
          setGlossary(savedGlossary);
        }
      })
      .catch((err) => console.error('Failed to hydrate local DB:', err));
  }, []);

  const handleUpdateSettings = useCallback((next: ReaderSettings) => {
    setSettings(next);
    saveSettings(next);
    document.documentElement.setAttribute('data-theme', next.theme);
  }, []);

  const handleCycleTheme = useCallback(() => {
    const idx = THEME_CYCLE.indexOf(settings.theme);
    const nextTheme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    handleUpdateSettings({ ...settings, theme: nextTheme });
  }, [settings, handleUpdateSettings]);

  const ingestPdfBuffer = useCallback(
    async (params: {
      buffer: ArrayBuffer;
      fileName: string;
      source: 'upload' | 'arxiv';
      arxivId?: string;
      overrideTitle?: string;
      overrideAuthors?: string;
    }) => {
      setImportStatus('正在解析論文頁數與封面預覽...');
      const id = await hashArrayBuffer(params.buffer);
      const doc = await loadPdfDocument(params.buffer);
      const pageCount = doc.numPages;

      const extracted = await extractPdfMetadata(doc);
      const thumbnailDataUrl = await generatePageThumbnail(doc, 1, 240);
      await doc.destroy();

      const fallbackName = params.fileName.replace(/\.pdf$/i, '').trim() || 'Untitled Paper';
      const now = Date.now();

      const existing = papers.find((p) => p.id === id);
      const record: PaperRecord = {
        id,
        title: params.overrideTitle?.trim() || extracted.title || fallbackName,
        authors: params.overrideAuthors?.trim() || extracted.authors || '',
        source: params.source,
        arxivId: params.arxivId,
        fileName: params.fileName,
        pageCount,
        fileSize: params.buffer.byteLength,
        currentPage: existing?.currentPage ?? 1,
        createdAt: existing?.createdAt ?? now,
        lastOpenedAt: now,
        thumbnailDataUrl: thumbnailDataUrl ?? existing?.thumbnailDataUrl,
      };

      await savePaperWithBlob(record, params.buffer);
      setPapers((prev) => [record, ...prev.filter((p) => p.id !== id)]);
      setActivePaper(record);
      setActiveBuffer(params.buffer);
    },
    [papers]
  );

  const handleUploadFile = async (file: File) => {
    setImporting(true);
    setImportError(null);
    setImportStatus(`正在讀取「${file.name}」...`);
    try {
      const buffer = await file.arrayBuffer();
      await ingestPdfBuffer({
        buffer,
        fileName: file.name,
        source: 'upload',
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'PDF 檔案解析失敗，請確認檔案未損毀。');
    } finally {
      setImporting(false);
      setImportStatus(null);
    }
  };

  const handleImportArxiv = async (input: string) => {
    const arxivId = parseArxivId(input);
    if (!arxivId) {
      setImportError('請輸入有效的 arXiv 論文編號或網址（例如 2502.14802 或 https://arxiv.org/abs/2502.14802）');
      return;
    }

    setImporting(true);
    setImportError(null);
    setImportStatus(`正在從 arXiv 下載論文 ${arxivId}...`);

    try {
      const [metaRes, pdfRes] = await Promise.all([
        fetch(`/api/arxiv?id=${encodeURIComponent(arxivId)}&mode=meta`),
        fetch(`/api/arxiv?id=${encodeURIComponent(arxivId)}&mode=pdf`),
      ]);

      if (!pdfRes.ok) {
        const errBody = (await pdfRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `下載 arXiv PDF 失敗 (HTTP ${pdfRes.status})`);
      }

      const meta = metaRes.ok
        ? ((await metaRes.json().catch(() => null)) as { title?: string; authors?: string } | null)
        : null;
      const buffer = await pdfRes.arrayBuffer();

      await ingestPdfBuffer({
        buffer,
        fileName: `arxiv-${arxivId.replace(/\//g, '_')}.pdf`,
        source: 'arxiv',
        arxivId,
        overrideTitle: meta?.title,
        overrideAuthors: meta?.authors,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '無法匯入 arXiv 論文');
    } finally {
      setImporting(false);
      setImportStatus(null);
    }
  };

  const handleOpenPaper = async (paper: PaperRecord) => {
    setImporting(true);
    setImportError(null);
    setImportStatus(`正在開啟「${paper.title}」...`);
    try {
      const buffer = await getPaperBlob(paper.id);
      if (!buffer) {
        throw new Error('找不到本機 PDF 快取資料，請重新匯入此論文。');
      }
      const now = Date.now();
      await updatePaperMeta(paper.id, { lastOpenedAt: now });
      const updated = { ...paper, lastOpenedAt: now };
      setPapers((prev) => [updated, ...prev.filter((p) => p.id !== paper.id)]);
      setActivePaper(updated);
      setActiveBuffer(buffer);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '開啟論文失敗');
    } finally {
      setImporting(false);
      setImportStatus(null);
    }
  };

  const handleDeletePaper = async (paperId: string) => {
    await deletePaper(paperId);
    setPapers((prev) => prev.filter((p) => p.id !== paperId));
  };

  const handlePaperProgressChange = useCallback((paperId: string, currentPage: number) => {
    setPapers((prev) =>
      prev.map((p) => (p.id === paperId ? { ...p, currentPage } : p))
    );
  }, []);

  const handleAddGlossaryEntry = async (entry: Omit<GlossaryEntry, 'id' | 'createdAt'>) => {
    const record: GlossaryEntry = {
      ...entry,
      id: `gl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    };
    await saveGlossaryEntry(record);
    setGlossary((prev) => [record, ...prev]);
  };

  const handleDeleteGlossaryEntry = async (id: string) => {
    await deleteGlossaryEntry(id);
    setGlossary((prev) => prev.filter((g) => g.id !== id));
  };

  return (
    <>
      {activePaper && activeBuffer ? (
        <ReaderWorkspace
          paper={activePaper}
          pdfBuffer={activeBuffer}
          settings={settings}
          glossary={glossary}
          onBackToLibrary={() => {
            setActivePaper(null);
            setActiveBuffer(null);
          }}
          onUpdateSettings={handleUpdateSettings}
          onCycleTheme={handleCycleTheme}
          onOpenSettings={() => setSettingsOpen(true)}
          onAddGlossaryEntry={handleAddGlossaryEntry}
          onDeleteGlossaryEntry={handleDeleteGlossaryEntry}
          onPaperProgressChange={handlePaperProgressChange}
        />
      ) : (
        <LibraryView
          papers={papers}
          theme={settings.theme}
          importing={importing}
          importStatus={importStatus}
          importError={importError}
          onUploadFile={handleUploadFile}
          onImportArxiv={handleImportArxiv}
          onOpenPaper={handleOpenPaper}
          onDeletePaper={handleDeletePaper}
          onCycleTheme={handleCycleTheme}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        hasActivePaper={Boolean(activePaper)}
        onClose={() => setSettingsOpen(false)}
        onChange={handleUpdateSettings}
        onClearCurrentPaperCache={
          activePaper
            ? async () => {
                const fn = (window as unknown as Record<string, unknown>).__bifolioClearCache;
                if (typeof fn === 'function') {
                  await (fn as () => Promise<void>)();
                }
              }
            : undefined
        }
      />
    </>
  );
}
