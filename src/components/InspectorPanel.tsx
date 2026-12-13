import React, { useEffect, useRef, useState } from 'react';
import { Download, Star } from 'lucide-react';
import type { HistogramData, PhotoItem, PhotoTransform } from '../types/viewer';

interface InspectorPanelProps {
  photo: PhotoItem | null;
  transform: PhotoTransform;
  histogram: HistogramData | null;
  onSetRating: (stars: number) => void;
  onOpenExport: () => void;
  onDownloadSampleDng: () => void;
}

type ChannelMode = 'rgb' | 'luma' | 'r' | 'g' | 'b';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  photo,
  transform,
  histogram,
  onSetRating,
  onOpenExport,
  onDownloadSampleDng,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [channelMode, setChannelMode] = useState<ChannelMode>('rgb');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 256;
    const cssH = 96;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // True neutral charcoal chart background
    ctx.fillStyle = '#0D0D0D';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle quarter-tone vertical grid lines (Zone III, V, VII)
    ctx.strokeStyle = '#1E1E1E';
    ctx.lineWidth = 1;
    for (const gx of [64, 128, 192]) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, cssH);
      ctx.stroke();
    }

    if (!histogram) return;

    const drawCurve = (bins: Uint32Array, fill: string, stroke: string) => {
      ctx.beginPath();
      ctx.moveTo(0, cssH);
      for (let x = 0; x < 256; x++) {
        const norm = Math.min(1, bins[x] / histogram.maxBin);
        const y = cssH - norm * (cssH - 6);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(255, cssH);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      ctx.beginPath();
      for (let x = 0; x < 256; x++) {
        const norm = Math.min(1, bins[x] / histogram.maxBin);
        const y = cssH - norm * (cssH - 6);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    ctx.globalCompositeOperation = 'screen';
    if (channelMode === 'rgb') {
      drawCurve(histogram.r, 'rgba(220, 72, 72, 0.28)', 'rgba(235, 92, 92, 0.85)');
      drawCurve(histogram.g, 'rgba(78, 186, 114, 0.26)', 'rgba(98, 206, 134, 0.82)');
      drawCurve(histogram.b, 'rgba(76, 138, 232, 0.3)', 'rgba(104, 160, 244, 0.85)');
      drawCurve(histogram.luma, 'rgba(242, 242, 242, 0.12)', 'rgba(242, 242, 242, 0.55)');
    } else if (channelMode === 'luma') {
      drawCurve(histogram.luma, 'rgba(242, 242, 242, 0.26)', 'rgba(242, 242, 242, 0.9)');
    } else if (channelMode === 'r') {
      drawCurve(histogram.r, 'rgba(220, 72, 72, 0.36)', 'rgba(240, 100, 100, 0.95)');
    } else if (channelMode === 'g') {
      drawCurve(histogram.g, 'rgba(78, 186, 114, 0.36)', 'rgba(98, 210, 136, 0.95)');
    } else if (channelMode === 'b') {
      drawCurve(histogram.b, 'rgba(76, 138, 232, 0.36)', 'rgba(106, 164, 246, 0.95)');
    }
    ctx.globalCompositeOperation = 'source-over';
  }, [histogram, channelMode]);

  if (!photo) {
    return (
      <aside className="w-[292px] bg-[#141414] border-l border-[#262626] p-5 shrink-0 flex flex-col justify-between select-none">
        <p className="text-[12px] text-[#828282]">No active image selected.</p>
      </aside>
    );
  }

  const exif = photo.exif;
  const exposureParts = [
    exif.shutterSpeed,
    exif.aperture,
    exif.iso ? `ISO ${exif.iso}` : undefined,
    exif.focalLength,
  ].filter(Boolean);

  const metaRows: Array<[string, string | undefined]> = [
    ['Camera', [exif.cameraMake, exif.cameraModel].filter(Boolean).join(' ') || undefined],
    ['Lens', exif.lensModel],
    ['Captured', exif.dateTaken],
    ['Dimensions', `${photo.width} × ${photo.height} px`],
    ['File Size', formatBytes(photo.sizeBytes)],
    ['Format', `${photo.extension} (${photo.decodeMode})`],
    ['Bit Depth', exif.bitDepth],
    ['Color Space', exif.colorSpace],
  ];

  return (
    <aside
      aria-label="Image inspector"
      className="w-[292px] bg-[#141414] border-l border-[#262626] shrink-0 flex flex-col overflow-y-auto select-none"
    >
      {/* RGB / Luminance Histogram Section */}
      <div className="p-4 border-b border-[#262626]">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-[12px] font-semibold text-[#F2F2F2]">Histogram</h2>
          <div className="flex items-center gap-0.5 bg-[#0D0D0D] p-0.5 rounded border border-[#262626]">
            {(['rgb', 'luma', 'r', 'g', 'b'] as ChannelMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setChannelMode(mode)}
                className={`px-1.5 py-0.5 text-[10px] font-mono-tabular rounded transition-colors ${
                  channelMode === mode
                    ? 'bg-[#262626] text-[#F2F2F2]'
                    : 'text-[#828282] hover:text-[#B5B5B5]'
                }`}
              >
                {mode === 'rgb' ? 'RGB' : mode === 'luma' ? 'Y' : mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded border border-[#262626] overflow-hidden bg-[#0D0D0D]">
          <canvas ref={canvasRef} className="w-full h-[96px] block" />
        </div>

        {histogram && (
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono-tabular text-[#828282]">
            <span>Blacks {histogram.shadowClipPct.toFixed(1)}%</span>
            <span>Mean {histogram.meanLuma}</span>
            <span>Whites {histogram.highlightClipPct.toFixed(1)}%</span>
          </div>
        )}
      </div>

      {/* Star Rating Section */}
      <div className="p-4 border-b border-[#262626]">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[12px] font-semibold text-[#F2F2F2]">Rating</h2>
          <span className="text-[11px] text-[#828282] font-mono-tabular">Keys 1–5</span>
        </div>
        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((star) => {
            const active = transform.rating >= star;
            return (
              <button
                key={star}
                type="button"
                onClick={() => onSetRating(transform.rating === star ? 0 : star)}
                aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                className="p-1 rounded hover:bg-[#1C1C1C] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A93C]"
              >
                <Star
                  className={`w-4 h-4 ${
                    active ? 'fill-[#E5A93C] text-[#E5A93C]' : 'text-[#484848] hover:text-[#828282]'
                  }`}
                />
              </button>
            );
          })}
          {transform.rating > 0 && (
            <button
              type="button"
              onClick={() => onSetRating(0)}
              className="ml-auto text-[11px] text-[#828282] hover:text-[#F2F2F2] transition-colors"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Exposure Summary + EXIF Table */}
      <div className="p-4 border-b border-[#262626] space-y-3">
        <h2 className="text-[12px] font-semibold text-[#F2F2F2]">EXIF & File Details</h2>

        {exposureParts.length > 0 && (
          <div className="py-2 px-2.5 bg-[#0D0D0D] border border-[#262626] rounded text-[12px] font-mono-tabular text-[#F2F2F2] flex flex-wrap items-center gap-x-2 gap-y-1">
            {exposureParts.map((part, idx) => (
              <React.Fragment key={part}>
                {idx > 0 && (
                  <span className="text-[#484848]" aria-hidden="true">
                    ·
                  </span>
                )}
                <span>{part}</span>
              </React.Fragment>
            ))}
          </div>
        )}

        <dl className="space-y-2 text-[12px]">
          {metaRows.map(([label, val]) =>
            val ? (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="text-[#828282] shrink-0">{label}</dt>
                <dd className="text-[#F2F2F2] text-right truncate font-mono-tabular text-[11.5px]" title={val}>
                  {val}
                </dd>
              </div>
            ) : null
          )}
        </dl>
      </div>

      {/* Active Transform State & Export Action */}
      <div className="p-4 space-y-3 mt-auto">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[#828282]">Transform</span>
          <span className="font-mono-tabular text-[#F2F2F2] text-[11.5px]">
            {transform.rotation}°
            {transform.flipH ? ' · Flip H' : ''}
            {transform.flipV ? ' · Flip V' : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenExport}
          className="w-full py-2 px-3 text-[12px] font-medium bg-[#1C1C1C] hover:bg-[#242424] text-[#F2F2F2] border border-[#303030] rounded transition-colors flex items-center justify-center gap-2"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Transformed Image</span>
        </button>

        <button
          type="button"
          onClick={onDownloadSampleDng}
          className="w-full py-1.5 px-3 text-[11.5px] text-[#828282] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] rounded transition-colors text-center"
        >
          Save sample binary .DNG for local RAW test
        </button>
      </div>
    </aside>
  );
};
