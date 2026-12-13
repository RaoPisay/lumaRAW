import type { ExportOptions, PhotoTransform } from '../types/viewer';

declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{ description?: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  }
}

/**
 * Renders the active photograph with non-destructive rotation and horizontal/vertical flips
 * baked into full-resolution pixels, then writes the file locally to disk.
 */
export async function exportTransformedImage(
  imgSrc: string,
  transform: PhotoTransform,
  options: ExportOptions
): Promise<{ width: number; height: number; sizeBytes: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to load image for export'));
    el.src = imgSrc;
  });

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const swapAxes = transform.rotation === 90 || transform.rotation === 270;
  const outW = swapAxes ? nh : nw;
  const outH = swapAxes ? nw : nh;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Offscreen canvas context unavailable');

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
  ctx.drawImage(img, -nw / 2, -nh / 2, nw, nh);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Image encoding failed'));
      },
      options.format,
      options.format === 'image/png' ? undefined : options.quality
    );
  });

  const ext = options.format === 'image/png' ? '.png' : options.format === 'image/webp' ? '.webp' : '.jpg';
  const finalName = options.filename.endsWith(ext) ? options.filename : `${options.filename}${ext}`;

  // Prefer native local File System Access save dialog when available, fall back to offline Blob download
  let savedViaPicker = false;
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: finalName,
        types: [
          {
            description: 'Exported Image',
            accept: { [options.format]: [ext] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      savedViaPicker = true;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
      // Fall back to direct download inside sandboxed iframe
    }
  }

  if (!savedViaPicker) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return { width: outW, height: outH, sizeBytes: blob.size };
}
