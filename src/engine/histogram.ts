import type { HistogramData } from '../types/viewer';

/**
 * Computes a real 256-bin R, G, B, and Rec.709 Luminance histogram directly from
 * the decoded image pixels on a fast offscreen canvas.
 */
export function computeHistogramFromImage(img: HTMLImageElement): HistogramData | null {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) return null;

  const maxEdge = 480;
  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }

  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);

  const totalPixels = w * h;
  let shadowClip = 0;
  let highlightClip = 0;
  let lumaSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    const lv = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);

    r[rv]++;
    g[gv]++;
    b[bv]++;
    luma[lv]++;

    lumaSum += lv;
    if (lv <= 3) shadowClip++;
    if (lv >= 252) highlightClip++;
  }

  // Use 99th-percentile bin peak (excluding extreme 0/255 spikes) so curves remain readable
  let maxBin = 1;
  for (let i = 2; i < 254; i++) {
    if (r[i] > maxBin) maxBin = r[i];
    if (g[i] > maxBin) maxBin = g[i];
    if (b[i] > maxBin) maxBin = b[i];
    if (luma[i] > maxBin) maxBin = luma[i];
  }

  return {
    r,
    g,
    b,
    luma,
    maxBin,
    shadowClipPct: (shadowClip / totalPixels) * 100,
    highlightClipPct: (highlightClip / totalPixels) * 100,
    meanLuma: Math.round(lumaSum / totalPixels),
  };
}
