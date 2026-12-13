import React from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Unlock,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scan,
  ZoomIn,
  ZoomOut,
  FileUp,
} from 'lucide-react';
import type { PhotoItem, PhotoTransform, ZoomLockMode } from '../types/viewer';

interface WorkspaceToolbarProps {
  photo: PhotoItem | null;
  activeIndex: number;
  totalVisible: number;
  transform: PhotoTransform;
  effectiveZoom: number;
  fitMode: 'fit' | 'custom';
  zoomLockMode: ZoomLockMode;
  slideshowActive: boolean;
  slideshowIntervalSec: number;
  showInspector: boolean;
  showFilmstrip: boolean;
  isFullscreen: boolean;
  onOpenFiles: () => void;
  onRotateCCW: () => void;
  onRotateCW: () => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onResetTransform: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onZoomFit: () => void;
  onZoom100: () => void;
  onToggleZoomLock: () => void;
  onToggleSlideshow: () => void;
  onChangeSlideshowInterval: (sec: number) => void;
  onToggleInspector: () => void;
  onToggleFilmstrip: () => void;
  onToggleFullscreen: () => void;
}

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  photo,
  activeIndex,
  totalVisible,
  transform,
  effectiveZoom,
  fitMode,
  zoomLockMode,
  slideshowActive,
  slideshowIntervalSec,
  showInspector,
  showFilmstrip,
  isFullscreen,
  onOpenFiles,
  onRotateCCW,
  onRotateCW,
  onFlipH,
  onFlipV,
  onResetTransform,
  onZoomOut,
  onZoomIn,
  onZoomFit,
  onZoom100,
  onToggleZoomLock,
  onToggleSlideshow,
  onChangeSlideshowInterval,
  onToggleInspector,
  onToggleFilmstrip,
  onToggleFullscreen,
}) => {
  const hasTransform = transform.rotation !== 0 || transform.flipH || transform.flipV;
  const zoomPct = Math.round(effectiveZoom * 100);

  return (
    <div className="h-11 px-4 bg-[#141414] border-b border-[#262626] flex items-center justify-between gap-4 shrink-0 select-none overflow-x-auto">
      {/* Left: Quiet unboxed file metadata with typographic separators */}
      <div className="flex items-center gap-2 min-w-0 text-[12px] text-[#828282]">
        <button
          type="button"
          onClick={onOpenFiles}
          title="Open individual image or RAW files"
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Files</span>
        </button>

        {photo && (
          <>
            <span className="text-[#363636]" aria-hidden="true">|</span>
            <span className="text-[#F2F2F2] font-medium truncate max-w-[220px]" title={photo.name}>
              {photo.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className={photo.isRaw ? 'text-[#E5A93C] font-medium whitespace-nowrap' : 'whitespace-nowrap'}>
              {photo.extension}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular whitespace-nowrap">
              {photo.width} × {photo.height}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular whitespace-nowrap">
              {String(activeIndex + 1).padStart(2, '0')} / {String(totalVisible).padStart(2, '0')}
            </span>
          </>
        )}
      </div>

      {/* Center: Transform & Zoom controls */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Rotate & Flip */}
        <button
          type="button"
          onClick={onRotateCCW}
          disabled={!photo}
          title="Rotate 90° Counter-Clockwise (Shift+R)"
          aria-label="Rotate counter-clockwise"
          className="p-1.5 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] disabled:opacity-35 rounded transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRotateCW}
          disabled={!photo}
          title="Rotate 90° Clockwise (R)"
          aria-label="Rotate clockwise"
          className="p-1.5 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] disabled:opacity-35 rounded transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFlipH}
          disabled={!photo}
          title="Flip Horizontal (H)"
          aria-label="Flip horizontal"
          className={`p-1.5 rounded transition-colors disabled:opacity-35 ${
            transform.flipH
              ? 'bg-[#E5A93C]/15 text-[#E5A93C]'
              : 'text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFlipV}
          disabled={!photo}
          title="Flip Vertical (V)"
          aria-label="Flip vertical"
          className={`p-1.5 rounded transition-colors disabled:opacity-35 ${
            transform.flipV
              ? 'bg-[#E5A93C]/15 text-[#E5A93C]'
              : 'text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
        </button>
        {hasTransform && (
          <button
            type="button"
            onClick={onResetTransform}
            title="Reset rotation and flips"
            className="px-2 py-1 text-[11px] text-[#828282] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] rounded transition-colors whitespace-nowrap"
          >
            Reset
          </button>
        )}

        <span className="mx-1.5 h-4 w-px bg-[#262626]" aria-hidden="true" />

        {/* Zoom Controls */}
        <button
          type="button"
          onClick={onZoomOut}
          disabled={!photo}
          title="Zoom Out (Ctrl + -)"
          aria-label="Zoom out"
          className="p-1.5 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] disabled:opacity-35 rounded transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitMode === 'fit' ? onZoom100 : onZoomFit}
          disabled={!photo}
          title="Click to toggle Fit / 100% (0 / Shift+1)"
          className="px-2 py-1 min-w-[54px] text-center font-mono-tabular text-[12px] text-[#F2F2F2] hover:bg-[#1C1C1C] disabled:opacity-35 rounded transition-colors whitespace-nowrap"
        >
          {zoomPct}%
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          disabled={!photo}
          title="Zoom In (Ctrl + +)"
          aria-label="Zoom in"
          className="p-1.5 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] disabled:opacity-35 rounded transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomFit}
          disabled={!photo}
          title="Fit to Window (0 or F)"
          className={`inline-flex items-center gap-1 px-2 py-1 text-[12px] rounded transition-colors whitespace-nowrap disabled:opacity-35 ${
            fitMode === 'fit'
              ? 'bg-[#1C1C1C] text-[#F2F2F2]'
              : 'text-[#828282] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          <Scan className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Fit</span>
        </button>

        {/* Zoom Lock vs Auto-Fit when navigating Left/Right */}
        <button
          type="button"
          onClick={onToggleZoomLock}
          title="Toggle Zoom behavior on Left/Right switch (L): Lock Zoom preserves magnification across photos; Auto-Fit resets to window"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] rounded transition-colors whitespace-nowrap ${
            zoomLockMode === 'lock'
              ? 'bg-[#E5A93C]/15 text-[#E5A93C]'
              : 'text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          {zoomLockMode === 'lock' ? (
            <Lock className="w-3 h-3" aria-hidden="true" />
          ) : (
            <Unlock className="w-3 h-3" aria-hidden="true" />
          )}
          <span>{zoomLockMode === 'lock' ? 'Lock Zoom' : 'Auto-Fit'}</span>
        </button>
      </div>

      {/* Right: Slideshow & Panel Visibility */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleSlideshow}
          disabled={totalVisible < 2}
          title="Play / Pause Slideshow (Space)"
          className={`inline-flex items-center gap-1.5 px-2 py-1 text-[12px] rounded transition-colors whitespace-nowrap disabled:opacity-35 ${
            slideshowActive
              ? 'bg-[#E5A93C]/15 text-[#E5A93C]'
              : 'text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          {slideshowActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{slideshowActive ? 'Playing' : 'Slideshow'}</span>
        </button>
        <select
          aria-label="Slideshow interval"
          value={slideshowIntervalSec}
          onChange={(e) => onChangeSlideshowInterval(Number(e.target.value))}
          className="bg-[#1C1C1C] border border-[#262626] text-[#B5B5B5] text-[11px] font-mono-tabular rounded px-1.5 py-1 focus:outline-none focus:border-[#E5A93C]"
        >
          <option value={2}>2s</option>
          <option value={3}>3s</option>
          <option value={5}>5s</option>
          <option value={8}>8s</option>
        </select>

        <span className="mx-1.5 h-4 w-px bg-[#262626]" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleFilmstrip}
          title="Toggle Filmstrip Bar (B)"
          aria-label="Toggle filmstrip"
          aria-pressed={showFilmstrip}
          className={`p-1.5 rounded transition-colors ${
            showFilmstrip
              ? 'bg-[#1C1C1C] text-[#F2F2F2]'
              : 'text-[#828282] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          <PanelBottom className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleInspector}
          title="Toggle EXIF & RGB Histogram Inspector (I)"
          aria-label="Toggle inspector"
          aria-pressed={showInspector}
          className={`p-1.5 rounded transition-colors ${
            showInspector
              ? 'bg-[#1C1C1C] text-[#F2F2F2]'
              : 'text-[#828282] hover:text-[#F2F2F2] hover:bg-[#1C1C1C]'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen Darkroom (F11)"
          aria-label="Toggle fullscreen"
          className="p-1.5 text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] rounded transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};
