import type { NormalizedBox, ThemeId } from '@/types';

/**
 * Samples border pixels around a block bounding box from a rendered PDF canvas
 * to seamlessly match the local paper or shaded callout background color.
 *
 * Returns a theme-adjusted CSS rgb(...) string for the translated overlay box.
 */
export function sampleBlockBackground(
  canvas: HTMLCanvasElement,
  bbox: NormalizedBox,
  theme: ThemeId
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) {
    return fallbackBgForTheme(theme);
  }

  const w = canvas.width;
  const h = canvas.height;
  const x0 = Math.max(1, Math.floor(bbox.x * w) - 2);
  const y0 = Math.max(1, Math.floor(bbox.y * h) - 2);
  const x1 = Math.min(w - 2, Math.ceil((bbox.x + bbox.width) * w) + 2);
  const y1 = Math.min(h - 2, Math.ceil((bbox.y + bbox.height) * h) + 2);
  const midX = Math.floor((x0 + x1) / 2);
  const midY = Math.floor((y0 + y1) / 2);

  const samplePoints: Array<[number, number]> = [
    [x0, y0],
    [midX, y0],
    [x1, y0],
    [x0, midY],
    [x1, midY],
    [x0, y1],
    [midX, y1],
    [x1, y1],
  ];

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  try {
    for (const [sx, sy] of samplePoints) {
      const pixel = ctx.getImageData(sx, sy, 1, 1).data;
      // Ignore very dark ink pixels in case a border sample landed on text/rule
      const luma = 0.299 * pixel[0] + 0.587 * pixel[1] + 0.114 * pixel[2];
      if (luma > 165) {
        rs.push(pixel[0]);
        gs.push(pixel[1]);
        bs.push(pixel[2]);
      }
    }
  } catch {
    return fallbackBgForTheme(theme);
  }

  if (rs.length === 0) {
    return fallbackBgForTheme(theme);
  }

  const r = median(rs);
  const g = median(gs);
  const b = median(bs);

  return adaptColorForTheme(r, g, b, theme);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function adaptColorForTheme(r: number, g: number, b: number, theme: ThemeId): string {
  if (theme === 'paper-light') {
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (theme === 'warm-sepia') {
    // Match CSS filter: sepia(0.18) brightness(0.97)
    const sr = Math.min(255, Math.round((r * 0.965 + 4) * 0.97));
    const sg = Math.min(255, Math.round((g * 0.945 + 2) * 0.97));
    const sb = Math.min(255, Math.round(b * 0.895 * 0.97));
    return `rgb(${sr}, ${sg}, ${sb})`;
  }
  // dark-ink: match CSS filter invert(0.89) hue-rotate(180deg)
  const invR = Math.round(255 - r * 0.89);
  const invG = Math.round(255 - g * 0.89);
  const invB = Math.round(255 - b * 0.89);
  return `rgb(${clampByte(invR)}, ${clampByte(invG)}, ${clampByte(invB)})`;
}

function clampByte(n: number): number {
  return Math.max(20, Math.min(248, n));
}

function fallbackBgForTheme(theme: ThemeId): string {
  if (theme === 'warm-sepia') return '#f5efe2';
  if (theme === 'dark-ink') return '#1c1d20';
  return '#ffffff';
}
