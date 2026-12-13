import type { LayoutBlock, LayoutBlockKind, NormalizedBox, PageLayout } from '@/types';

export const LAYOUT_ANALYZER_VERSION = 4;

export interface RawTextItem {
  str: string;
  /** Normalized left coordinate [0..1] in top-left viewport space */
  x: number;
  /** Normalized top coordinate [0..1] in top-left viewport space */
  y: number;
  /** Normalized width [0..1] */
  width: number;
  /** Normalized height [0..1] */
  height: number;
  /** Normalized baseline Y [0..1] */
  baselineY: number;
  /** Raw font size normalized by page height */
  fontSizeRatio: number;
  fontName: string;
  fontFamily: string;
  isRotated: boolean;
}

export interface AnalyzePageInput {
  pageNumber: number;
  width: number;
  height: number;
  items: RawTextItem[];
  translateReferences?: boolean;
  /** True if an earlier page already entered the References/Bibliography section */
  startsInReferences?: boolean;
}

export interface AnalyzePageResult {
  layout: PageLayout;
  endsInReferences: boolean;
}

interface LineSegment {
  x: number;
  y: number;
  width: number;
  height: number;
  baselineY: number;
  fontSizeRatio: number;
  text: string;
  items: RawTextItem[];
  fontNames: Set<string>;
  fontFamilies: Set<string>;
  itemCount: number;
  isTabularRow: boolean;
  column: 'left' | 'right' | 'full';
}

interface TableBand {
  top: number;
  bottom: number;
  left: number;
  right: number;
  rowCount: number;
}

const HEADING_KEYWORD_RE =
  /^(Abstract|ABSTRACT|Introduction|INTRODUCTION|Background|BACKGROUND|Related\s+Work|RELATED\s+WORK|Preliminaries|Method|Methodology|METHOD|Approach|Model|Architecture|Experiments?|Experimental\s+Setup|Evaluation|Results?|Discussion|Analysis|Limitations?|Broader\s+Impact|Ethical\s+Considerations?|Conclusion|Conclusions|Future\s+Work|Acknowledgm?ents?|References|REFERENCES|Bibliography|Appendix(\s+[A-Z0-9])?)\b/;

const NUMBERED_HEADING_RE = /^(\d+(\.\d+){0,3}\.?|[A-Z]\.(\d+\.?)*)\s+[A-Z]/;

const CAPTION_START_RE = /^(Figure|Fig\.|Table|Algorithm|Listing)\s+\d+[\.:](?:\s|$)/i;

const PAGE1_FOOTNOTE_META_RE =
  /(correspondence\s+to:|equal\s+contribution|proceedings\s+of\s+the|international\s+conference\s+on|copyright\s+\d{4}|preprint\.\s*under\s+review|<[^>\s]+@[^>\s]+>)/i;

const LIST_START_RE = /^([•●▪◦‣\-–—]|\(\d+\)|\(\w\)|\d+[.)])\s+/;

const REFERENCES_HEADING_RE = /^(references|bibliography)\s*$/i;

const MATH_FONT_RE = /(cmmi|cmsy|cmex|msbm|msam|eufm|math|symbol|stmary)/i;

const MATH_CHAR_RE = /[=∑∏∫∂∇∈∉∀∃≤≥≠≈≡±×÷→←↔⇒⇔∞√∝∧∨¬∪∩⊂⊃⊆⊇α-ωΑ-Ω⟨⟩‖]/g;

/**
 * Extracts normalized RawTextItem entries from pdf.js textContent + viewport.
 */
export function extractRawTextItems(
  textContent: {
    items: Array<Record<string, unknown>>;
    styles?: Record<string, { fontFamily?: string }>;
  },
  viewport: { width: number; height: number; transform: number[] }
): RawTextItem[] {
  const styles = textContent.styles ?? {};
  const result: RawTextItem[] = [];
  const vpW = viewport.width || 1;
  const vpH = viewport.height || 1;

  for (const raw of textContent.items) {
    if (typeof raw.str !== 'string') continue;
    const str = raw.str;
    if (!str.trim()) continue;

    const tr = raw.transform as number[] | undefined;
    if (!tr || tr.length < 6) continue;

    const m = multiplyTransform(viewport.transform, tr);
    const angle = Math.atan2(m[1], m[0]);
    const isRotated = Math.abs(angle) > 0.25; // > ~14 deg (filters vertical arXiv margin stamps)

    const fontHeightPx = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]) || 10;
    const rawWidth = typeof raw.width === 'number' ? raw.width : 0;
    const scaleX = Math.hypot(viewport.transform[0], viewport.transform[1]) || 1;
    const widthPx = Math.abs(rawWidth * scaleX);

    const baselineY = m[5] / vpH;
    const fontSizeRatio = fontHeightPx / vpH;
    const topY = clamp01((m[5] - fontHeightPx * 0.88) / vpH);
    const height = clamp01((fontHeightPx * 1.16) / vpH);
    const x = clamp01(m[4] / vpW);
    const width = clamp01(widthPx / vpW);

    const fontName = typeof raw.fontName === 'string' ? raw.fontName : '';
    const fontFamily = styles[fontName]?.fontFamily ?? '';

    result.push({
      str,
      x,
      y: topY,
      width,
      height,
      baselineY: clamp01(baselineY),
      fontSizeRatio,
      fontName,
      fontFamily,
      isRotated,
    });
  }

  return result;
}

/**
 * Pure deterministic layout analyzer for academic PDF pages.
 * Separates multi-column flow, protects figures/tables/equations/stamps,
 * reconstructs paragraphs with hyphenation repair, and calculates non-overlapping bounds.
 */
export function analyzePageLayout(input: AnalyzePageInput): AnalyzePageResult {
  const {
    pageNumber,
    width,
    height,
    translateReferences = false,
    startsInReferences = false,
  } = input;

  // 1. Filter out rotated margin stamps (e.g. vertical arXiv IDs) and degenerate items
  const validItems = input.items.filter(
    (item) => !item.isRotated && item.str.trim().length > 0 && item.fontSizeRatio > 0.004
  );

  if (validItems.length === 0) {
    return {
      layout: {
        pageNumber,
        width,
        height,
        aspectRatio: width / (height || 1),
        isTwoColumn: false,
        gutterX: null,
        bodyFontSizeRatio: 0.0126,
        blocks: [],
        analyzerVersion: LAYOUT_ANALYZER_VERSION,
      },
      endsInReferences: startsInReferences,
    };
  }

  // Estimate body font size prioritizing prose-like runs (ignoring numeric table cells)
  const bodyFontSizeRatio = estimateBodyFontSize(validItems);

  // 2. Group items into visual rows by baseline Y, then split horizontally at column/table gaps
  const rows = groupItemsIntoRows(validItems, bodyFontSizeRatio);
  let rawSegments: LineSegment[] = [];

  for (const row of rows) {
    const segments = splitRowIntoSegments(row, bodyFontSizeRatio);
    const isTabularRow = detectTabularRow(segments);
    for (const seg of segments) {
      seg.isTabularRow = isTabularRow;
      rawSegments.push(seg);
    }
  }

  // 3. Detect two-column layout gutter from non-tabular body segments
  const { isTwoColumn, gutterX } = detectTwoColumnLayout(rawSegments, bodyFontSizeRatio);

  // 3b. If two-column detected, split any segment that still straddles gutterX with an internal gap
  if (isTwoColumn && gutterX !== null) {
    const refined: LineSegment[] = [];
    for (const seg of rawSegments) {
      const splitPair = trySplitSegmentAtGutter(seg, gutterX, bodyFontSizeRatio);
      if (splitPair) {
        refined.push(...splitPair);
      } else {
        refined.push(seg);
      }
    }
    rawSegments = refined;
  }

  // Assign initial column membership to every segment
  for (const seg of rawSegments) {
    if (!isTwoColumn || gutterX === null) {
      seg.column = 'full';
    } else {
      const rightEdge = seg.x + seg.width;
      const crossesGutter = seg.x < gutterX - 0.012 && rightEdge > gutterX + 0.012;
      if (crossesGutter) {
        seg.column = 'full';
      } else if (rightEdge <= gutterX + 0.022) {
        seg.column = 'left';
      } else if (seg.x >= gutterX - 0.022) {
        seg.column = 'right';
      } else {
        seg.column = 'full';
      }
    }
  }

  // Compute typical body line pitch across non-tabular segments
  const medianLinePitch = estimateMedianLinePitch(rawSegments, bodyFontSizeRatio);

  // 3c. Propagate 'full' column to trailing short lines of full-width blocks (e.g. last line of wide captions/titles)
  if (isTwoColumn) {
    propagateFullWidthContinuations(rawSegments, medianLinePitch);
  }

  // 4. Identify multi-row tabular / chart bands scoped by both Y and X
  const protectedTableBands = detectTabularBands(rawSegments);
  for (const seg of rawSegments) {
    if (
      !seg.isTabularRow &&
      !CAPTION_START_RE.test(seg.text) &&
      !HEADING_KEYWORD_RE.test(seg.text) &&
      !NUMBERED_HEADING_RE.test(seg.text) &&
      isInsideTableBand(seg, protectedTableBands, bodyFontSizeRatio) &&
      seg.text.length < 72
    ) {
      seg.isTabularRow = true;
    }
  }

  // 5. Partition segments into vertical reading bands separated by full-width barriers
  const orderedZones = partitionIntoReadingZones(rawSegments, isTwoColumn);

  // 6. Merge segments within each zone into semantic LayoutBlocks
  const mergedBlocks: LayoutBlock[] = [];
  let blockCounter = 0;
  let inReferences = startsInReferences;
  let seenTitleOnPage1 = false;
  let seenBodyStartOnPage1 = false;

  for (const zone of orderedZones) {
    const zoneBlocks = mergeZoneSegments(zone.segments, {
      pageNumber,
      column: zone.column,
      bodyFontSizeRatio,
      medianLinePitch,
      isTwoColumn,
    });

    for (const draft of zoneBlocks) {
      const trimmed = draft.text.trim();
      if (!trimmed) continue;

      if (REFERENCES_HEADING_RE.test(trimmed)) {
        inReferences = true;
      }

      const kind = classifyBlockKind(draft, {
        pageNumber,
        bodyFontSizeRatio,
        isTwoColumn,
        inReferences,
        seenTitleOnPage1,
        seenBodyStartOnPage1,
      });

      if (pageNumber === 1) {
        if (kind === 'title') {
          seenTitleOnPage1 = true;
        } else if (
          kind === 'heading' ||
          (kind === 'paragraph' && trimmed.length > 140) ||
          /^abstract\b/i.test(trimmed)
        ) {
          seenBodyStartOnPage1 = true;
        }
      }

      const translatable = isKindTranslatable(kind, trimmed, translateReferences);

      blockCounter += 1;
      mergedBlocks.push({
        id: `p${pageNumber}-b${blockCounter}`,
        pageNumber,
        order: blockCounter,
        column: draft.column,
        kind,
        translatable,
        text: trimmed,
        bbox: draft.bbox,
        maxBottomY: Math.min(0.985, draft.bbox.y + draft.bbox.height + 0.015),
        fontSizeRatio: draft.fontSizeRatio,
        lineHeightRatio: draft.lineHeightRatio,
        lineCount: draft.lineCount,
        isBold: draft.isBold,
        isItalic: draft.isItalic,
        textAlign: draft.textAlign,
        indentRatio: draft.indentRatio,
      });
    }
  }

  // 7. Compute safe maxBottomY (vertical slack to the next block overlapping horizontally)
  computeSafeVerticalBounds(mergedBlocks);

  return {
    layout: {
      pageNumber,
      width,
      height,
      aspectRatio: width / (height || 1),
      isTwoColumn,
      gutterX,
      bodyFontSizeRatio,
      blocks: mergedBlocks,
      analyzerVersion: LAYOUT_ANALYZER_VERSION,
    },
    endsInReferences: inReferences,
  };
}

// ---------------------------------------------------------------------------
// Internal Geometry & Heuristic Helpers
// ---------------------------------------------------------------------------

function multiplyTransform(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function estimateBodyFontSize(items: RawTextItem[]): number {
  const buckets = new Map<number, number>();
  for (const item of items) {
    const t = item.str.trim();
    // Prioritize alphabetic prose runs so dense numeric tables don't skew body font estimation
    const alphaCount = (t.match(/[a-zA-Z]/g) ?? []).length;
    if (alphaCount < 3) continue;
    const rounded = Math.round(item.fontSizeRatio * 1000) / 1000;
    buckets.set(rounded, (buckets.get(rounded) ?? 0) + alphaCount);
  }
  if (buckets.size === 0) {
    for (const item of items) {
      const rounded = Math.round(item.fontSizeRatio * 1000) / 1000;
      buckets.set(rounded, (buckets.get(rounded) ?? 0) + item.str.trim().length);
    }
  }
  let bestSize = 0.0126;
  let bestWeight = -1;
  for (const [size, weight] of buckets.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bestSize = size;
    }
  }
  return Math.max(0.0085, Math.min(0.03, bestSize));
}

function groupItemsIntoRows(items: RawTextItem[], bodyFont: number): RawTextItem[][] {
  const sorted = [...items].sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
  const rows: { anchorY: number; items: RawTextItem[] }[] = [];
  const yTol = Math.max(bodyFont * 0.5, 0.0052);

  for (const item of sorted) {
    let matched: { anchorY: number; items: RawTextItem[] } | null = null;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 5); i--) {
      if (Math.abs(item.baselineY - rows[i].anchorY) <= yTol) {
        matched = rows[i];
        break;
      }
    }
    if (matched) {
      matched.items.push(item);
      if (item.fontSizeRatio >= bodyFont * 0.85) {
        matched.anchorY = matched.anchorY * 0.7 + item.baselineY * 0.3;
      }
    } else {
      rows.push({ anchorY: item.baselineY, items: [item] });
    }
  }

  return rows.map((r) => r.items.sort((a, b) => a.x - b.x));
}

function splitRowIntoSegments(row: RawTextItem[], bodyFont: number): LineSegment[] {
  const groups: RawTextItem[][] = [];
  // Academic two-column gutters are typically 0.022–0.045; normal inter-word spaces are ~0.004–0.011
  const gapThreshold = Math.max(bodyFont * 1.45, 0.018);

  for (const item of row) {
    if (groups.length === 0) {
      groups.push([item]);
      continue;
    }
    const currentGroup = groups[groups.length - 1];
    const prev = currentGroup[currentGroup.length - 1];
    const prevRight = prev.x + prev.width;
    const gap = item.x - prevRight;

    if (gap > gapThreshold) {
      groups.push([item]);
    } else {
      currentGroup.push(item);
    }
  }

  return groups.map((group) => buildLineSegment(group, bodyFont));
}

function trySplitSegmentAtGutter(
  seg: LineSegment,
  gutterX: number,
  bodyFont: number
): LineSegment[] | null {
  if (seg.items.length < 2) return null;
  if (!(seg.x < gutterX - 0.01 && seg.x + seg.width > gutterX + 0.01)) return null;

  // Find an internal gap straddling gutterX
  let bestIdx = -1;
  let bestGap = 0;

  for (let i = 1; i < seg.items.length; i++) {
    const prevRight = seg.items[i - 1].x + seg.items[i - 1].width;
    const currLeft = seg.items[i].x;
    const gap = currLeft - prevRight;
    const straddlesGutter = prevRight <= gutterX + 0.02 && currLeft >= gutterX - 0.02;
    if (straddlesGutter && gap > Math.max(bodyFont * 1.0, 0.013) && gap > bestGap) {
      bestGap = gap;
      bestIdx = i;
    }
  }

  if (bestIdx === -1) return null;

  const leftSeg = buildLineSegment(seg.items.slice(0, bestIdx), bodyFont);
  const rightSeg = buildLineSegment(seg.items.slice(bestIdx), bodyFont);
  leftSeg.isTabularRow = seg.isTabularRow;
  rightSeg.isTabularRow = seg.isTabularRow;
  return [leftSeg, rightSeg];
}

function buildLineSegment(items: RawTextItem[], bodyFont: number): LineSegment {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let baselineWeighted = 0;
  let fontSizeWeighted = 0;
  let totalChars = 0;

  const fontNames = new Set<string>();
  const fontFamilies = new Set<string>();
  let text = '';

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.width);
    maxY = Math.max(maxY, it.y + it.height);

    const len = Math.max(1, it.str.length);
    baselineWeighted += it.baselineY * len;
    fontSizeWeighted += it.fontSizeRatio * len;
    totalChars += len;

    if (it.fontName) fontNames.add(it.fontName);
    if (it.fontFamily) fontFamilies.add(it.fontFamily);

    if (i > 0) {
      const prev = items[i - 1];
      const gap = it.x - (prev.x + prev.width);
      const needsSpace =
        gap > bodyFont * 0.16 &&
        !text.endsWith(' ') &&
        !it.str.startsWith(' ') &&
        !/^[.,;:!?)}\]]/.test(it.str) &&
        !/[(\[{]$/.test(text);
      if (needsSpace) {
        text += ' ';
      }
    }
    text += it.str;
  }

  return {
    x: clamp01(minX),
    y: clamp01(minY),
    width: clamp01(maxX - minX),
    height: clamp01(maxY - minY),
    baselineY: clamp01(baselineWeighted / Math.max(1, totalChars)),
    fontSizeRatio: fontSizeWeighted / Math.max(1, totalChars),
    text: text.replace(/\s+/g, ' ').trim(),
    items,
    fontNames,
    fontFamilies,
    itemCount: items.length,
    isTabularRow: false,
    column: 'full',
  };
}

function detectTabularRow(segments: LineSegment[]): boolean {
  if (segments.length < 3) return false;

  // Exclude simple footnote markers (*, 1, †) paired with a normal prose line
  const substantive = segments.filter((s) => s.text.length > 1 || /\d/.test(s.text));
  if (substantive.length < 3) return false;

  const numericCells = substantive.filter((s) => /^[\d.,%±+\-–—()<>†*]+$/.test(s.text)).length;
  const shortCells = substantive.filter((s) => s.text.length <= 22).length;
  const hasProseSentence = substantive.some((s) => s.text.length > 42 && s.text.includes(' '));

  // Real table rows either contain multiple numeric scores or 4+ short cell headers without long prose
  if (numericCells >= 2) return true;
  if (substantive.length >= 4 && shortCells >= 3 && !hasProseSentence) return true;
  if (substantive.length === 3 && shortCells === 3 && !hasProseSentence && !substantive.some((s) => /https?:\/\//i.test(s.text))) {
    // Check that all 3 aren't just justified words from a single column
    const span = substantive[substantive.length - 1].x + substantive[substantive.length - 1].width - substantive[0].x;
    if (span > 0.42) return true;
  }

  return false;
}

function detectTwoColumnLayout(
  segments: LineSegment[],
  bodyFont: number
): { isTwoColumn: boolean; gutterX: number | null } {
  const candidates = segments.filter(
    (s) =>
      !s.isTabularRow &&
      s.y > 0.08 &&
      s.y < 0.92 &&
      s.width >= 0.14 &&
      s.width <= 0.44 &&
      s.fontSizeRatio >= bodyFont * 0.8 &&
      s.fontSizeRatio <= bodyFont * 1.35
  );

  if (candidates.length < 8) {
    return { isTwoColumn: false, gutterX: null };
  }

  let bestGutter = 0.5;
  let bestScore = -1;

  for (let gx = 0.45; gx <= 0.55; gx += 0.005) {
    let leftCount = 0;
    let rightCount = 0;
    let crossingCount = 0;

    for (const seg of candidates) {
      const right = seg.x + seg.width;
      if (right <= gx + 0.01) {
        leftCount += 1;
      } else if (seg.x >= gx - 0.01) {
        rightCount += 1;
      } else {
        crossingCount += 1;
      }
    }

    if (leftCount >= 4 && rightCount >= 4 && crossingCount <= candidates.length * 0.15) {
      const balance = Math.min(leftCount, rightCount) / Math.max(leftCount, rightCount);
      // Prefer gutters closer to the visual center of the page (0.49–0.51) on ties
      const centerBonus = 1 - Math.abs(gx - 0.495) * 2;
      const score =
        (leftCount + rightCount - crossingCount * 3) * (0.5 + balance * 0.5) * (0.9 + centerBonus * 0.1);
      if (score > bestScore) {
        bestScore = score;
        bestGutter = gx;
      }
    }
  }

  if (bestScore > 0) {
    return { isTwoColumn: true, gutterX: Math.round(bestGutter * 1000) / 1000 };
  }

  return { isTwoColumn: false, gutterX: null };
}

function propagateFullWidthContinuations(segments: LineSegment[], medianLinePitch: number): void {
  const sorted = [...segments].sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr.column === 'full' || curr.isTabularRow) continue;

    // Look back for a recent full-width line immediately above
    for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
      const prev = sorted[j];
      if (prev.column !== 'full' || prev.isTabularRow) continue;

      const dy = curr.baselineY - prev.baselineY;
      const sameFont = Math.abs(curr.fontSizeRatio - prev.fontSizeRatio) <= 0.0018;
      const alignedLeft = Math.abs(curr.x - prev.x) <= 0.02;
      const centeredBelow =
        Math.abs(curr.x + curr.width / 2 - (prev.x + prev.width / 2)) <= 0.035;

      // Ensure there is no sibling right-column line at the exact same baseline as curr
      const hasSiblingAtSameY = sorted.some(
        (other) =>
          other !== curr &&
          Math.abs(other.baselineY - curr.baselineY) <= 0.008 &&
          other.column !== curr.column
      );

      if (
        !hasSiblingAtSameY &&
        dy > 0.004 &&
        dy <= Math.max(medianLinePitch * 1.45, prev.fontSizeRatio * 1.65) &&
        sameFont &&
        (alignedLeft || centeredBelow)
      ) {
        curr.column = 'full';
        break;
      }
    }
  }
}

function detectTabularBands(segments: LineSegment[]): TableBand[] {
  const tabSegs = segments.filter((s) => s.isTabularRow).sort((a, b) => a.y - b.y);
  if (tabSegs.length === 0) return [];

  const bands: TableBand[] = [];
  for (const s of tabSegs) {
    const prev = bands[bands.length - 1];
    if (prev && s.y - prev.bottom <= 0.032) {
      prev.bottom = Math.max(prev.bottom, s.y + s.height);
      prev.left = Math.min(prev.left, s.x);
      prev.right = Math.max(prev.right, s.x + s.width);
      prev.rowCount += 1;
    } else {
      bands.push({
        top: s.y,
        bottom: s.y + s.height,
        left: s.x,
        right: s.x + s.width,
        rowCount: 1,
      });
    }
  }

  // Require at least 2 tabular rows to form an enclosing table region
  return bands.filter((b) => b.rowCount >= 4 && b.bottom - b.top >= 0.018);
}

function isInsideTableBand(seg: LineSegment, bands: TableBand[], bodyFont: number): boolean {
  const midY = seg.y + seg.height * 0.5;
  const segRight = seg.x + seg.width;
  for (const band of bands) {
    const insideY = midY >= band.top - bodyFont * 1.2 && midY <= band.bottom + bodyFont * 1.0;
    const overlapX = Math.min(segRight, band.right) - Math.max(seg.x, band.left);
    if (insideY && overlapX > 0.01) {
      return true;
    }
  }
  return false;
}

interface ReadingZone {
  column: 'left' | 'right' | 'full';
  segments: LineSegment[];
}

function partitionIntoReadingZones(
  segments: LineSegment[],
  isTwoColumn: boolean
): ReadingZone[] {
  const sorted = [...segments].sort((a, b) => a.y - b.y || a.x - b.x);
  if (!isTwoColumn) {
    return [{ column: 'full', segments: sorted }];
  }

  const zones: ReadingZone[] = [];
  let leftBuf: LineSegment[] = [];
  let rightBuf: LineSegment[] = [];
  let fullBuf: LineSegment[] = [];

  const flushColumns = () => {
    if (leftBuf.length > 0) {
      zones.push({ column: 'left', segments: leftBuf });
      leftBuf = [];
    }
    if (rightBuf.length > 0) {
      zones.push({ column: 'right', segments: rightBuf });
      rightBuf = [];
    }
  };

  const flushFull = () => {
    if (fullBuf.length > 0) {
      zones.push({ column: 'full', segments: fullBuf });
      fullBuf = [];
    }
  };

  for (const seg of sorted) {
    if (seg.column === 'full') {
      flushColumns();
      fullBuf.push(seg);
    } else {
      flushFull();
      if (seg.column === 'left') {
        leftBuf.push(seg);
      } else {
        rightBuf.push(seg);
      }
    }
  }

  flushFull();
  flushColumns();

  return zones;
}

function estimateMedianLinePitch(segments: LineSegment[], bodyFont: number): number {
  const pitches: number[] = [];
  const byCol: Record<string, LineSegment[]> = { left: [], right: [], full: [] };
  for (const seg of segments) {
    if (!seg.isTabularRow) {
      byCol[seg.column].push(seg);
    }
  }

  for (const list of Object.values(byCol)) {
    list.sort((a, b) => a.baselineY - b.baselineY);
    for (let i = 1; i < list.length; i++) {
      const diff = list[i].baselineY - list[i - 1].baselineY;
      if (diff > bodyFont * 0.75 && diff < bodyFont * 1.9) {
        pitches.push(diff);
      }
    }
  }

  if (pitches.length === 0) {
    return bodyFont * 1.22;
  }

  pitches.sort((a, b) => a - b);
  return pitches[Math.floor(pitches.length / 2)];
}

interface DraftBlock {
  column: 'left' | 'right' | 'full';
  lines: LineSegment[];
  text: string;
  bbox: NormalizedBox;
  fontSizeRatio: number;
  lineHeightRatio: number;
  lineCount: number;
  isBold: boolean;
  isItalic: boolean;
  textAlign: 'left' | 'center' | 'justify';
  indentRatio: number;
  isTabular: boolean;
}

function mergeZoneSegments(
  segments: LineSegment[],
  ctx: {
    pageNumber: number;
    column: 'left' | 'right' | 'full';
    bodyFontSizeRatio: number;
    medianLinePitch: number;
    isTwoColumn: boolean;
  }
): DraftBlock[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
  const groups: LineSegment[][] = [];

  const xs = sorted.filter((s) => !s.isTabularRow).map((s) => s.x).sort((a, b) => a - b);
  const colLeftX = xs.length > 0 ? xs[Math.floor(xs.length * 0.1)] : sorted[0].x;
  const colRightX = sorted.reduce((acc, s) => Math.max(acc, s.x + s.width), 0);
  const colWidth = Math.max(0.1, colRightX - colLeftX);

  for (const seg of sorted) {
    if (groups.length === 0) {
      groups.push([seg]);
      continue;
    }

    const currentGroup = groups[groups.length - 1];
    const prev = currentGroup[currentGroup.length - 1];

    if (shouldBreakParagraph(prev, seg, currentGroup, colLeftX, colWidth, ctx)) {
      groups.push([seg]);
    } else {
      currentGroup.push(seg);
    }
  }

  return groups.map((lines) => finalizeDraftBlock(lines, ctx.column, colLeftX, colWidth));
}

function shouldBreakParagraph(
  prev: LineSegment,
  curr: LineSegment,
  currentGroup: LineSegment[],
  colLeftX: number,
  colWidth: number,
  ctx: { bodyFontSizeRatio: number; medianLinePitch: number }
): boolean {
  if (prev.isTabularRow !== curr.isTabularRow) return true;
  if (curr.isTabularRow) return true;

  const pitch = curr.baselineY - prev.baselineY;
  const sameFontSize = Math.abs(curr.fontSizeRatio - prev.fontSizeRatio) <= 0.0016;

  // Keep multi-line titles and multi-line large headings together!
  if (
    prev.fontSizeRatio >= ctx.bodyFontSizeRatio * 1.18 &&
    sameFontSize &&
    pitch <= prev.fontSizeRatio * 1.65 &&
    currentGroup.length < 4
  ) {
    return false;
  }

  const localPitch = Math.max(ctx.medianLinePitch, prev.fontSizeRatio * 1.15);

  // Significant vertical gap between paragraphs (e.g. ICML/NeurIPS paragraph gap ≈ 1.45× line pitch)
  if (pitch > localPitch * 1.28) {
    return true;
  }

  // Font size shift (Title -> Authors, Heading -> Body, Body -> Footnote)
  const sizeRatio = curr.fontSizeRatio / Math.max(0.001, prev.fontSizeRatio);
  if (sizeRatio > 1.13 || sizeRatio < 0.87) {
    return true;
  }

  // Caption always starts a fresh block
  if (CAPTION_START_RE.test(curr.text)) {
    return true;
  }

  // List bullet / numbered item starts a fresh block
  if (LIST_START_RE.test(curr.text)) {
    return true;
  }

  // Standalone heading lines break before & after (unless multi-line heading with identical large font handled above)
  if (isLikelyHeadingLine(curr.text, curr.fontSizeRatio, ctx.bodyFontSizeRatio)) {
    return true;
  }
  if (
    currentGroup.length <= 2 &&
    isLikelyHeadingLine(prev.text, prev.fontSizeRatio, ctx.bodyFontSizeRatio)
  ) {
    return true;
  }

  // Equation / formula isolation
  if (isLikelyFormulaText(curr.text) || isLikelyFormulaText(prev.text)) {
    return true;
  }

  // First-line indentation (ACL / IEEE / Springer templates without extra paragraph gap)
  const currIndent = curr.x - colLeftX;
  const prevIndent = prev.x - colLeftX;
  const prevWidthFrac = prev.width / colWidth;
  if (
    currIndent > ctx.bodyFontSizeRatio * 0.9 &&
    prevIndent < ctx.bodyFontSizeRatio * 0.45 &&
    (prevWidthFrac < 0.88 || /[.!?]["')\]\d]*$/.test(prev.text))
  ) {
    return true;
  }

  // Short preceding line ending in sentence punctuation followed by capitalized start
  if (
    prevWidthFrac < 0.72 &&
    /[.!?]["')\]\d]*$/.test(prev.text) &&
    /^[A-Z]/.test(curr.text) &&
    pitch > localPitch * 1.06
  ) {
    return true;
  }

  return false;
}

function finalizeDraftBlock(
  lines: LineSegment[],
  column: 'left' | 'right' | 'full',
  colLeftX: number,
  colWidth: number
): DraftBlock {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let fontSum = 0;
  let weightSum = 0;

  for (const l of lines) {
    minX = Math.min(minX, l.x);
    minY = Math.min(minY, l.y);
    maxX = Math.max(maxX, l.x + l.width);
    maxY = Math.max(maxY, l.y + l.height);
    const w = Math.max(1, l.text.length);
    fontSum += l.fontSizeRatio * w;
    weightSum += w;
  }

  // De-hyphenate wrapped English lines and seamlessly rejoin line-wrapped URLs
  let joined = '';
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].text.trim();
    if (i === 0) {
      joined = t;
    } else if (isWrappedUrlContinuation(joined, t)) {
      joined = joined + t;
    } else if (/[a-zA-Z]-$/.test(joined) && /^[a-z]/.test(t)) {
      // Remove line-break hyphen
      joined = joined.slice(0, -1) + t;
    } else {
      joined += ' ' + t;
    }
  }

  joined = joined
    // Normalize common LaTeX Type-1 accent artifacts (e.g. "Jim´ enez" -> "Jiménez")
    .replace(/´\s*([aeiouAEIOU])/g, (_, ch: string) => {
      const map: Record<string, string> = {
        a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú',
        A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú',
      };
      return map[ch] ?? ch;
    })
    .replace(/\s*´\s*/g, '')
    // Repair stray spaces right after protocol (e.g. "https: //arxiv.org")
    .replace(/(https?:)\s+\/\//gi, '$1//')
    .replace(/\s+/g, ' ')
    .trim();

  const avgFont = fontSum / Math.max(1, weightSum);
  const pitches: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    pitches.push(lines[i].baselineY - lines[i - 1].baselineY);
  }
  const lineHeightRatio =
    pitches.length > 0
      ? pitches.reduce((a, b) => a + b, 0) / pitches.length
      : avgFont * 1.24;

  const centerOffsets = lines.map((l) => Math.abs(l.x + l.width / 2 - (colLeftX + colWidth / 2)));
  const avgCenterOffset =
    centerOffsets.reduce((a, b) => a + b, 0) / Math.max(1, centerOffsets.length);
  const isCentered =
    lines.length <= 3 &&
    avgCenterOffset < 0.035 &&
    lines[0].width < colWidth * 0.9;

  const isJustified = lines.length >= 3 && (maxX - minX) / colWidth > 0.85;
  const textAlign: 'left' | 'center' | 'justify' = isCentered
    ? 'center'
    : isJustified
      ? 'justify'
      : 'left';

  const allFonts = Array.from(lines.flatMap((l) => Array.from(l.fontNames))).join(' ');
  const isBold = /bold|bx|sb|heavy|black/i.test(allFonts);
  const isItalic = /italic|oblique|sl|it\b/i.test(allFonts);

  const indentRatio = Math.max(0, (lines[0].x - minX) / Math.max(0.05, maxX - minX));

  return {
    column,
    lines,
    text: joined,
    bbox: {
      x: clamp01(minX),
      y: clamp01(minY),
      width: clamp01(maxX - minX),
      height: clamp01(maxY - minY),
    },
    fontSizeRatio: avgFont,
    lineHeightRatio,
    lineCount: lines.length,
    isBold,
    isItalic,
    textAlign,
    indentRatio,
    isTabular: lines.some((l) => l.isTabularRow),
  };
}

function isWrappedUrlContinuation(prevJoined: string, nextLine: string): boolean {
  const urlTail = prevJoined.match(/(?:https?:\/\/|www\.)[^\s]+$/i);
  if (!urlTail) return false;
  const tail = urlTail[0];

  // If the URL ended on a delimiter (e.g. "https://github." or ".../repo/"), join directly
  if (/[./\-_:?&=~#]$/.test(tail)) {
    const firstToken = nextLine.split(/\s+/)[0] ?? '';
    // Avoid swallowing a normal new sentence starting after a complete URL ending in "."
    const isCompleteUrl = /\.[a-z]{2,}\/[^\s]*\.$/i.test(tail);
    const looksLikeNewSentence = /^[A-Z][a-z]+$/.test(firstToken) && !/[/_.-]/.test(firstToken);
    if (isCompleteUrl && looksLikeNewSentence) {
      return false;
    }
    return true;
  }

  // Or if the next line itself starts with a path/domain fragment like "/repo" or ".com/..."
  if (/^(\/|\.[a-z]{2,})/i.test(nextLine)) {
    return true;
  }

  return false;
}

function classifyBlockKind(
  draft: DraftBlock,
  ctx: {
    pageNumber: number;
    bodyFontSizeRatio: number;
    isTwoColumn: boolean;
    inReferences: boolean;
    seenTitleOnPage1: boolean;
    seenBodyStartOnPage1: boolean;
  }
): LayoutBlockKind {
  const text = draft.text.trim();
  const { bbox, fontSizeRatio } = draft;
  const body = ctx.bodyFontSizeRatio;

  // 1. Running headers, footers, page numbers
  if (
    (bbox.y < 0.075 && draft.lineCount <= 2 && text.length < 130 && !CAPTION_START_RE.test(text)) ||
    (bbox.y > 0.925 && draft.lineCount <= 2 && text.length < 110 && !CAPTION_START_RE.test(text))
  ) {
    if (ctx.pageNumber > 1 || /^\d{1,3}$/.test(text) || fontSizeRatio <= body * 1.05) {
      return 'metadata';
    }
  }

  // 2. Table cells / diagram annotations
  if (draft.isTabular) {
    return 'figure_label';
  }

  // 3. Captions (Figure 1., Table 2., Algorithm 1.)
  if (CAPTION_START_RE.test(text)) {
    return 'caption';
  }

  // 4. Page 1 Title & Authors/Affiliations protection
  if (ctx.pageNumber === 1 && bbox.y < 0.34) {
    if (
      !ctx.seenTitleOnPage1 &&
      fontSizeRatio >= body * 1.2 &&
      draft.lineCount <= 4 &&
      text.length >= 12
    ) {
      return 'title';
    }
    if (ctx.seenTitleOnPage1 && !ctx.seenBodyStartOnPage1) {
      const looksLikeAbstractOrSection =
        /^abstract\b/i.test(text) || NUMBERED_HEADING_RE.test(text) || text.length > 260;
      if (!looksLikeAbstractOrSection) {
        return 'metadata';
      }
    }
  }

  // 5. References section
  if (ctx.inReferences) {
    if (REFERENCES_HEADING_RE.test(text)) {
      return 'heading';
    }
    return 'reference';
  }

  // 6. Display formulas / equations
  const hasMathFont = draft.lines.some((l) =>
    Array.from(l.fontNames).some((f) => MATH_FONT_RE.test(f))
  );
  if (isLikelyFormulaText(text, hasMathFont)) {
    return 'formula';
  }

  // 7. Short isolated chart/figure labels (no real prose)
  if (isLikelyFigureLabel(text, draft, body)) {
    return 'figure_label';
  }

  // 8. Section Headings
  if (isLikelyHeadingLine(text, fontSizeRatio, body) && draft.lineCount <= 2) {
    return 'heading';
  }

  // 9. Footnotes (smaller font near bottom of page) & Page 1 affiliation/copyright metadata
  if (ctx.pageNumber === 1 && bbox.y > 0.75 && PAGE1_FOOTNOTE_META_RE.test(text)) {
    return 'metadata';
  }
  if (bbox.y > 0.76 && fontSizeRatio < body * 0.86) {
    return 'footnote';
  }

  // 10. Bullet / numbered list items
  if (LIST_START_RE.test(text)) {
    return 'list';
  }

  return 'paragraph';
}

function isLikelyHeadingLine(text: string, fontSize: number, bodyFont: number): boolean {
  const clean = text.trim();
  if (clean.length === 0 || clean.length > 105) return false;
  if (/[.?!]$/.test(clean) && !NUMBERED_HEADING_RE.test(clean)) return false;

  if (HEADING_KEYWORD_RE.test(clean) && clean.length <= 55) return true;
  if (NUMBERED_HEADING_RE.test(clean) && clean.length <= 85 && !clean.includes(', ')) return true;
  if (fontSize >= bodyFont * 1.15 && clean.length <= 90 && !/^\d+$/.test(clean)) return true;

  return false;
}

function isLikelyFormulaText(text: string, hasMathFont = false): boolean {
  const clean = text.trim();
  if (!clean) return false;

  const hasEqNum = /\(\d{1,3}\)\s*$/.test(clean) && clean.length < 120;
  const mathMatches = clean.match(MATH_CHAR_RE)?.length ?? 0;
  const alphaWords = clean.match(/[a-zA-Z]{3,}/g)?.length ?? 0;

  if (hasEqNum && (mathMatches >= 1 || alphaWords <= 4)) return true;
  if (mathMatches >= 3 && alphaWords <= 3) return true;
  if (hasMathFont && alphaWords <= 2 && clean.length < 80) return true;
  if (
    /^[a-zA-Z0-9_^{}()\[\]+\-*/=<>.,|\s\\]+$/.test(clean) &&
    clean.includes('=') &&
    alphaWords <= 2
  ) {
    return true;
  }

  return false;
}

function isLikelyFigureLabel(text: string, draft: DraftBlock, bodyFont: number): boolean {
  const clean = text.trim();
  if (clean.length > 48) return false;
  if (HEADING_KEYWORD_RE.test(clean) || NUMBERED_HEADING_RE.test(clean)) return false;

  if (/^[\d.,%±+\-–—/()×x\s]+$/.test(clean)) return true;

  if (draft.lineCount === 1 && draft.fontSizeRatio < bodyFont * 0.88 && clean.length < 30) {
    const wordCount = clean.split(/\s+/).length;
    if (wordCount <= 4 && !/[.?!]$/.test(clean)) {
      return true;
    }
  }

  return false;
}

function isKindTranslatable(
  kind: LayoutBlockKind,
  text: string,
  translateReferences: boolean
): boolean {
  if (kind === 'metadata' || kind === 'formula' || kind === 'figure_label') {
    return false;
  }
  if (kind === 'reference') {
    return translateReferences;
  }
  if (!/[a-zA-Z\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]{2,}/.test(text)) {
    return false;
  }
  return true;
}

function computeSafeVerticalBounds(blocks: LayoutBlock[]): void {
  for (let i = 0; i < blocks.length; i++) {
    const curr = blocks[i];
    const currBottom = curr.bbox.y + curr.bbox.height;
    let nearestNextTop = 0.965;

    for (let j = 0; j < blocks.length; j++) {
      if (i === j) continue;
      const other = blocks[j];
      if (other.bbox.y <= currBottom - 0.004) continue;

      const overlapX =
        Math.min(curr.bbox.x + curr.bbox.width, other.bbox.x + other.bbox.width) -
        Math.max(curr.bbox.x, other.bbox.x);

      if (overlapX > 0.01) {
        nearestNextTop = Math.min(nearestNextTop, other.bbox.y - 0.004);
      }
    }

    const slack = Math.max(0, nearestNextTop - currBottom);
    curr.maxBottomY = clamp01(currBottom + Math.min(slack * 0.72, 0.022));
  }
}
