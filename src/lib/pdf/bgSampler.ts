import type { NormalizedBox } from '@/types';

/**
 * Samples border pixels around a block bounding box from a rendered PDF canvas
 * to seamlessly match the local paper or shaded callout background color.
 *
 * Returns the raw light-space rgb(...) color. Because the parent page surface applies
 * the theme's `.bifolio-pdf-surface` CSS filter uniformly to both the canvas and the
 * overlay layer, the sampled background blends pixel-for-pixel across Paper Light,
 * Warm Sepia, and Dark Ink themes with zero rectangular seam.
 */
export function sampleBlockBackground(
  canvas: HTMLCanvasElement,
  bbox: NormalizedBox
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) {
    return '#ffffff';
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
      // Ignore dark ink pixels in case a border sample landed on text/rule
      const luma = 0.299 * pixel[0] + 0.587 * pixel[1] + 0.114 * pixel[2];
      if (pixel[3] > 200 && luma > 165) {
        rs.push(pixel[0]);
        gs.push(pixel[1]);
        bs.push(pixel[2]);
      }
    }
  } catch {
    return '#ffffff';
  }

  if (rs.length === 0) {
    return '#ffffff';
  }

  return `rgb(${median(rs)}, ${median(gs)}, ${median(bs)})`;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
