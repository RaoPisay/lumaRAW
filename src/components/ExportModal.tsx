import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { ExportOptions, PhotoItem, PhotoTransform } from '../types/viewer';
import { exportTransformedImage } from '../engine/exportImage';

interface ExportModalProps {
  photo: PhotoItem | null;
  transform: PhotoTransform;
  onClose: () => void;
  onExportSuccess: (message: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  photo,
  transform,
  onClose,
  onExportSuccess,
}) => {
  const stem = photo ? photo.name.replace(/\.[^.]+$/, '') : 'photo';
  const [format, setFormat] = useState<ExportOptions['format']>('image/png');
  const [quality, setQuality] = useState(92);
  const [filename, setFilename] = useState(`${stem}_edited`);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFilename(`${stem}_edited`);
    setError(null);
  }, [stem]);

  if (!photo) return null;

  const swapAxes = transform.rotation === 90 || transform.rotation === 270;
  const outW = swapAxes ? photo.height : photo.width;
  const outH = swapAxes ? photo.width : photo.height;

  const handleExport = async () => {
    setIsExporting(true);
    setError(null);
    try {
      const res = await exportTransformedImage(photo.src, transform, {
        format,
        quality: quality / 100,
        filename: filename.trim() || `${stem}_edited`,
      });
      const ext = format === 'image/png' ? 'PNG' : format === 'image/webp' ? 'WebP' : 'JPEG';
      onExportSuccess(`Exported ${ext} (${res.width} × ${res.height})`);
      onClose();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError((err as Error)?.message || 'Export failed.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export transformed image"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#F2F2F2]">Export Image to Disk</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1 text-[#828282] hover:text-[#F2F2F2] rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 bg-[#0D0D0D] border border-[#262626] rounded text-[12px] space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#828282]">Source</span>
              <span className="text-[#F2F2F2] truncate max-w-[230px]">{photo.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#828282]">Output Dimensions</span>
              <span className="font-mono-tabular text-[#F2F2F2]">
                {outW} × {outH} px
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#828282]">Baked Transforms</span>
              <span className="font-mono-tabular text-[#E5A93C]">
                {transform.rotation}°{transform.flipH ? ' · Flip H' : ''}
                {transform.flipV ? ' · Flip V' : ''}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="export-filename" className="block text-[12px] text-[#B5B5B5]">
              Filename
            </label>
            <input
              id="export-filename"
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full px-3 py-2 bg-[#0D0D0D] border border-[#262626] rounded text-[13px] font-mono-tabular text-[#F2F2F2] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-[12px] text-[#B5B5B5]">Format</span>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['image/png', 'PNG'],
                ['image/jpeg', 'JPEG'],
                ['image/webp', 'WebP'],
              ] as Array<[ExportOptions['format'], string]>).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFormat(val)}
                  className={`py-2 text-[12px] font-medium rounded border transition-colors ${
                    format === val
                      ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-[#E5A93C]'
                      : 'bg-[#0D0D0D] border-[#262626] text-[#B5B5B5] hover:text-[#F2F2F2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {format !== 'image/png' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <label htmlFor="export-quality" className="text-[#B5B5B5]">
                  Compression Quality
                </label>
                <span className="font-mono-tabular text-[#F2F2F2]">{quality}%</span>
              </div>
              <input
                id="export-quality"
                type="range"
                min={60}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full accent-[#E5A93C]"
              />
            </div>
          )}

          {error && <p className="text-[12px] text-red-400">{error}</p>}
        </div>

        <div className="px-5 py-3.5 bg-[#0D0D0D] border-t border-[#262626] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[12px] font-medium text-[#B5B5B5] hover:text-[#F2F2F2] rounded transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-[12px] font-semibold bg-[#E5A93C] text-[#0D0D0D] rounded hover:bg-[#EEB852] disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Rendering…' : 'Save to Disk'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
