import { describe, expect, it } from 'vitest';
import {
  analyzePageLayout,
  type RawTextItem,
} from '@/lib/pdf/layoutAnalyzer';

function makeLine(
  str: string,
  x: number,
  y: number,
  width: number,
  fontSize = 0.0126,
  extra?: Partial<RawTextItem>
): RawTextItem {
  return {
    str,
    x,
    y: y - fontSize * 0.88,
    width,
    height: fontSize * 1.16,
    baselineY: y,
    fontSizeRatio: fontSize,
    fontName: 'g_body',
    fontFamily: 'serif',
    isRotated: false,
    ...extra,
  };
}

describe('PDF multi-column layout analyzer', () => {
  it('separates two columns cleanly, filters rotated arXiv stamps, and de-hyphenates prose', () => {
    const items: RawTextItem[] = [
      // Vertical arXiv margin watermark (should be filtered out)
      makeLine('arXiv:2502.14802v2 [cs.CL] 19 Jun 2025', 0.05, 0.7, 0.5, 0.02, {
        isRotated: true,
      }),
      // Running header (should be metadata / non-translatable)
      makeLine('From RAG to Memory: Non-Parametric Continual Learning', 0.2, 0.06, 0.56, 0.011),
      // Full-width Figure caption
      makeLine('Figure 1. Evaluation of continual learning across three tasks.', 0.09, 0.25, 0.8, 0.0113),
      // Left column paragraph 1 (with line-break hyphen)
      makeLine('Non-parametric continual learning enables large lan-', 0.09, 0.34, 0.38),
      makeLine('guage models to incorporate new knowledge rapidly.', 0.09, 0.355, 0.37),
      makeLine('It avoids catastrophic forgetting during inference.', 0.09, 0.37, 0.36),
      // Left column paragraph 2 (larger vertical gap = 0.024)
      makeLine('Second left paragraph starts here cleanly without', 0.09, 0.394, 0.38),
      makeLine('merging into the right column or previous block.', 0.09, 0.409, 0.37),
      // Right column heading + paragraph
      makeLine('2. Related Work', 0.51, 0.34, 0.16, 0.0145),
      makeLine('Retrieval-augmented generation pairs a retriever', 0.51, 0.365, 0.38),
      makeLine('with a generator to access external knowledge.', 0.51, 0.38, 0.36),
      makeLine('Recent graph methods further enhance multi-hop', 0.51, 0.395, 0.38),
      makeLine('reasoning across interconnected passages.', 0.51, 0.41, 0.34),
      // Display equation in right column (should be protected)
      makeLine('L(θ) = − ∑ log P(y | x, θ) (1)', 0.56, 0.46, 0.28, 0.0126),
    ];

    const { layout } = analyzePageLayout({
      pageNumber: 2,
      width: 612,
      height: 792,
      items,
    });

    expect(layout.isTwoColumn).toBe(true);
    expect(layout.gutterX).not.toBeNull();

    // Rotated arXiv stamp must not appear at all
    expect(layout.blocks.some((b) => b.text.includes('arXiv:2502'))).toBe(false);

    // Running header must be non-translatable metadata
    const header = layout.blocks.find((b) => b.text.includes('From RAG to Memory'));
    expect(header?.kind).toBe('metadata');
    expect(header?.translatable).toBe(false);

    // Full-width caption detected
    const caption = layout.blocks.find((b) => b.kind === 'caption');
    expect(caption?.column).toBe('full');
    expect(caption?.translatable).toBe(true);

    // De-hyphenation verified ("lan-" + "guage" -> "language")
    const leftP1 = layout.blocks.find(
      (b) => b.column === 'left' && b.text.includes('Non-parametric')
    );
    expect(leftP1?.text).toContain('large language models');
    expect(leftP1?.text).not.toContain('Retrieval-augmented');

    // Reading order: full-width caption comes before left column, which comes before right column
    const rightHeading = layout.blocks.find(
      (b) => b.column === 'right' && b.text.includes('2. Related Work')
    );
    expect(rightHeading?.kind).toBe('heading');
    expect(caption!.order).toBeLessThan(leftP1!.order);
    expect(leftP1!.order).toBeLessThan(rightHeading!.order);

    // Display equation protected
    const eq = layout.blocks.find((b) => b.text.includes('L(θ)'));
    expect(eq?.kind).toBe('formula');
    expect(eq?.translatable).toBe(false);

    // Safe vertical bounds never exceed the top of the next block in the same column
    const leftP2 = layout.blocks.find(
      (b) => b.column === 'left' && b.text.includes('Second left paragraph')
    );
    expect(leftP1!.maxBottomY).toBeLessThanOrEqual(leftP2!.bbox.y);
  });

  it('protects References entries by default unless translateReferences is true', () => {
    const items: RawTextItem[] = [
      makeLine('References', 0.09, 0.2, 0.1, 0.015),
      makeLine('Haveliwala, T. H. Topic-sensitive PageRank. WWW 2002.', 0.09, 0.23, 0.38),
      makeLine('Lewis, P. et al. Retrieval-Augmented Generation. NeurIPS 2020.', 0.09, 0.26, 0.38),
    ];

    const defaultRes = analyzePageLayout({
      pageNumber: 10,
      width: 612,
      height: 792,
      items,
      translateReferences: false,
    });
    expect(defaultRes.endsInReferences).toBe(true);
    const refsDefault = defaultRes.layout.blocks.filter((b) => b.kind === 'reference');
    expect(refsDefault.length).toBeGreaterThan(0);
    expect(refsDefault.every((b) => !b.translatable)).toBe(true);

    const enabledRes = analyzePageLayout({
      pageNumber: 10,
      width: 612,
      height: 792,
      items,
      translateReferences: true,
    });
    const refsEnabled = enabledRes.layout.blocks.filter((b) => b.kind === 'reference');
    expect(refsEnabled.every((b) => b.translatable)).toBe(true);
  });

  it('rejoins line-wrapped URLs without inserting a space after dots or slashes', () => {
    const items: RawTextItem[] = [
      makeLine('Code and data are available at https://github.', 0.09, 0.72, 0.37),
      makeLine('com/OSU-NLP-Group/HippoRAG. Further experiments', 0.09, 0.735, 0.38),
      makeLine('validate our approach across benchmarks.', 0.09, 0.75, 0.34),
    ];

    const { layout } = analyzePageLayout({
      pageNumber: 1,
      width: 612,
      height: 792,
      items,
    });

    const block = layout.blocks.find((b) => b.text.includes('Code and data'));
    expect(block?.text).toContain('https://github.com/OSU-NLP-Group/HippoRAG.');
    expect(block?.text).not.toContain('github. com');
  });
});
