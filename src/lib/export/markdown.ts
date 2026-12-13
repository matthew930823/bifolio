import type {
  AnnotationRecord,
  BlockTranslationState,
  HighlightColor,
  PageLayout,
  PaperRecord,
} from '@/types';

const COLOR_LABELS: Record<HighlightColor, string> = {
  amber: '重點標記',
  mint: '方法 / 靈感',
  sky: '概念 / 術語',
  rose: '疑問 / 待查',
};

/**
 * Exports all highlights and margin notes for a paper as clean Obsidian/Notion-ready Markdown.
 */
export function buildNotesMarkdown(
  paper: PaperRecord,
  annotations: AnnotationRecord[]
): string {
  const lines: string[] = [
    `# ${paper.title}`,
    '',
    `- **Authors**: ${paper.authors || 'Unknown'}`,
    `- **Pages**: ${paper.pageCount}`,
    ...(paper.arxivId ? [`- **arXiv**: https://arxiv.org/abs/${paper.arxivId}`] : []),
    `- **Exported via**: Bifolio (${new Date().toISOString().slice(0, 10)})`,
    '',
    '---',
    '',
    `## 閱讀標記與筆記（共 ${annotations.length} 則）`,
    '',
  ];

  if (annotations.length === 0) {
    lines.push('_尚無閱讀標記或筆記。_');
    return lines.join('\n');
  }

  const byPage = new Map<number, AnnotationRecord[]>();
  for (const ann of annotations) {
    const bucket = byPage.get(ann.pageNumber) ?? [];
    bucket.push(ann);
    byPage.set(ann.pageNumber, bucket);
  }

  const sortedPages = Array.from(byPage.keys()).sort((a, b) => a - b);
  for (const page of sortedPages) {
    lines.push(`### Page ${page}`);
    lines.push('');
    for (const ann of byPage.get(page) ?? []) {
      const tag = COLOR_LABELS[ann.color] ?? ann.color;
      lines.push(`- **[${tag}]**`);
      lines.push(`  > ${ann.quote.replace(/\n/g, '\n  > ')}`);
      if (ann.translation?.trim()) {
        lines.push(`  - **譯文**：${ann.translation.trim()}`);
      }
      if (ann.note.trim()) {
        lines.push(`  - **筆記**：${ann.note.trim()}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

/**
 * Exports all analyzed & translated pages as a structured side-by-side bilingual Markdown document.
 */
export function buildBilingualPaperMarkdown(
  paper: PaperRecord,
  pageLayouts: Map<number, PageLayout>,
  translations: Map<string, BlockTranslationState>
): string {
  const lines: string[] = [
    `# ${paper.title}`,
    '',
    `> **雙語對照閱讀稿** · Exported by Bifolio · ${new Date().toISOString().slice(0, 10)}`,
    '',
    '---',
    '',
  ];

  const pages = Array.from(pageLayouts.keys()).sort((a, b) => a - b);
  for (const p of pages) {
    const layout = pageLayouts.get(p);
    if (!layout) continue;

    const translatable = layout.blocks.filter((b) => b.translatable);
    if (translatable.length === 0) continue;

    lines.push(`## Page ${p}`);
    lines.push('');

    for (const block of translatable) {
      const tr = translations.get(block.id)?.text;
      if (block.kind === 'title') {
        lines.push(`### ${tr || block.text}`);
        if (tr) lines.push(`*${block.text}*`);
      } else if (block.kind === 'heading') {
        lines.push(`#### ${tr || block.text}`);
        if (tr) lines.push(`*${block.text}*`);
      } else {
        if (tr) {
          lines.push(tr);
          lines.push('');
        }
        lines.push(`> ${block.text}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const safeName = filename.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 100);
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName.endsWith('.md') ? safeName : `${safeName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
