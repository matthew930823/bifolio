import { describe, expect, it } from 'vitest';
import type { AnnotationRecord, BlockTranslationState, PageLayout, PaperRecord } from '@/types';
import {
  buildBilingualPaperMarkdown,
  buildNotesMarkdown,
} from '@/lib/export/markdown';

const PAPER: PaperRecord = {
  id: 'paper-1',
  title: 'From RAG to Memory',
  authors: 'Bernal Jimenez Gutierrez, Yiheng Shu',
  source: 'arxiv',
  arxivId: '2502.14802',
  fileName: 'hipporag2.pdf',
  pageCount: 19,
  fileSize: 2500000,
  currentPage: 2,
  createdAt: 1700000000000,
  lastOpenedAt: 1700000000000,
};

describe('Markdown export generators', () => {
  it('exports grouped reading notes and highlights cleanly', () => {
    const annotations: AnnotationRecord[] = [
      {
        id: 'a1',
        paperId: PAPER.id,
        pageNumber: 2,
        quote: 'Personalized PageRank enables multi-hop reasoning.',
        translation: '個人化 PageRank 能實現多跳推理。',
        note: 'Core graph retrieval mechanism.',
        color: 'amber',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const md = buildNotesMarkdown(PAPER, annotations);
    expect(md).toContain('# From RAG to Memory');
    expect(md).toContain('https://arxiv.org/abs/2502.14802');
    expect(md).toContain('### Page 2');
    expect(md).toContain('> Personalized PageRank enables multi-hop reasoning.');
    expect(md).toContain('**譯文**：個人化 PageRank 能實現多跳推理。');
    expect(md).toContain('**筆記**：Core graph retrieval mechanism.');
  });

  it('exports bilingual side-by-side markdown pages', () => {
    const layout: PageLayout = {
      pageNumber: 1,
      width: 612,
      height: 792,
      aspectRatio: 612 / 792,
      isTwoColumn: true,
      gutterX: 0.495,
      bodyFontSizeRatio: 0.0126,
      analyzerVersion: 3,
      blocks: [
        {
          id: 'p1-b1',
          pageNumber: 1,
          order: 1,
          column: 'full',
          kind: 'title',
          translatable: true,
          text: 'From RAG to Memory',
          bbox: { x: 0.15, y: 0.1, width: 0.7, height: 0.04 },
          maxBottomY: 0.16,
          fontSizeRatio: 0.018,
          lineHeightRatio: 0.022,
          lineCount: 1,
          isBold: true,
          isItalic: false,
          textAlign: 'center',
          indentRatio: 0,
        },
        {
          id: 'p1-b2',
          pageNumber: 1,
          order: 2,
          column: 'left',
          kind: 'paragraph',
          translatable: true,
          text: 'Continual learning is essential.',
          bbox: { x: 0.09, y: 0.3, width: 0.38, height: 0.05 },
          maxBottomY: 0.37,
          fontSizeRatio: 0.0126,
          lineHeightRatio: 0.015,
          lineCount: 2,
          isBold: false,
          isItalic: false,
          textAlign: 'justify',
          indentRatio: 0,
        },
      ],
    };

    const layouts = new Map<number, PageLayout>([[1, layout]]);
    const translations = new Map<string, BlockTranslationState>([
      ['p1-b1', { status: 'done', text: '從 RAG 邁向記憶' }],
      ['p1-b2', { status: 'done', text: '持續學習至關重要。' }],
    ]);

    const md = buildBilingualPaperMarkdown(PAPER, layouts, translations);
    expect(md).toContain('## Page 1');
    expect(md).toContain('### 從 RAG 邁向記憶');
    expect(md).toContain('持續學習至關重要。');
    expect(md).toContain('> Continual learning is essential.');
  });
});
