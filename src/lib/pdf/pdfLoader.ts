import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { PageLayout } from '@/types';
import {
  analyzePageLayout,
  extractRawTextItems,
} from './layoutAnalyzer';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

export async function getPdfJs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      }
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function loadPdfDocument(buffer: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await getPdfJs();
  // Clone slice so pdf.js worker transfer does not detach the caller's ArrayBuffer
  const copy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjs.getDocument({
    data: copy,
    useSystemFonts: true,
    cMapPacked: true,
  });
  return loadingTask.promise;
}

export async function extractPdfMetadata(doc: PDFDocumentProxy): Promise<{
  title: string;
  authors: string;
}> {
  try {
    const meta = await doc.getMetadata();
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const metaTitle = typeof info.Title === 'string' ? info.Title.trim() : '';
    const metaAuthor = typeof info.Author === 'string' ? info.Author.trim() : '';

    // Many arXiv PDFs omit or put generic filename in info.Title; fall back to page 1 title block
    let fallbackTitle = metaTitle;
    if (!fallbackTitle || fallbackTitle.length < 4 || /\.pdf$/i.test(fallbackTitle)) {
      const page1 = await doc.getPage(1);
      const { layout } = await analyzePdfPage(page1, 1);
      const titleBlock = layout.blocks.find((b) => b.kind === 'title');
      if (titleBlock?.text) {
        fallbackTitle = titleBlock.text;
      }
    }

    return {
      title: fallbackTitle,
      authors: metaAuthor,
    };
  } catch {
    return { title: '', authors: '' };
  }
}

export async function generatePageThumbnail(
  doc: PDFDocumentProxy,
  pageNumber = 1,
  targetWidth = 240
): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  try {
    const page = await doc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return undefined;
  }
}

export async function analyzePdfPage(
  page: PDFPageProxy,
  pageNumber: number,
  options?: { translateReferences?: boolean; startsInReferences?: boolean }
): Promise<{ layout: PageLayout; endsInReferences: boolean }> {
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const items = extractRawTextItems(
    textContent as unknown as {
      items: Array<Record<string, unknown>>;
      styles?: Record<string, { fontFamily?: string }>;
    },
    viewport
  );

  return analyzePageLayout({
    pageNumber,
    width: viewport.width,
    height: viewport.height,
    items,
    translateReferences: options?.translateReferences ?? false,
    startsInReferences: options?.startsInReferences ?? false,
  });
}

export async function hashArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .slice(0, 16)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback fast non-crypto fingerprint
  const view = new Uint8Array(buffer);
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(view.length / 4096));
  for (let i = 0; i < view.length; i += step) {
    hash ^= view[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fp-${(hash >>> 0).toString(16)}-${view.length}`;
}
