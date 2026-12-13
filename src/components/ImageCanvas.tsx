import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  ImageOff,
  Lock,
  Minimize2,
  Unlock,
} from 'lucide-react';
import type { PhotoItem, PhotoTransform, ZoomLockMode } from '../types/viewer';

interface ImageCanvasProps {
  photo: PhotoItem | null;
  activeIndex: number;
  totalVisible: number;
  transform: PhotoTransform;
  zoom: number;
  fitMode: 'fit' | 'custom';
  zoomLockMode: ZoomLockMode;
  pan: { x: number; y: number };
  isFullscreen: boolean;
  isDecoding: boolean;
  isDragOver: boolean;
  onFitScaleChange: (scale: number) => void;
  onStageSizeChange: (size: { width: number; height: number }) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  onWheelZoom: (deltaY: number, cursorOffsetX: number, cursorOffsetY: number) => void;
  onDoubleClickToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onExitFullscreen: () => void;
  onOpenFolder: () => void;
  onResetFilters: () => void;
  onImageElementLoaded: (img: HTMLImageElement) => void;
  hasAnyPhotos: boolean;
}

export const ImageCanvas: React.FC<ImageCanvasProps> = ({
  photo,
  activeIndex,
  totalVisible,
  transform,
  zoom,
  fitMode,
  zoomLockMode,
  pan,
  isFullscreen,
  isDecoding,
  isDragOver,
  onFitScaleChange,
  onStageSizeChange,
  onPanChange,
  onWheelZoom,
  onDoubleClickToggle,
  onPrev,
  onNext,
  onExitFullscreen,
  onOpenFolder,
  onResetFilters,
  onImageElementLoaded,
  hasAnyPhotos,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 1000, height: 640 });
  const [isDragging, setIsDragging] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [fsHudVisible, setFsHudVisible] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [photo?.id, photo?.src]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setStageSize({ width, height });
          onStageSizeChange({ width, height });
        }
      }
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [onStageSizeChange]);

  // Compute exact fit scale respecting 90/270 rotation axis swap
  const swapAxes = transform.rotation === 90 || transform.rotation === 270;
  const effectiveNatW = photo ? (swapAxes ? photo.height : photo.width) : 1;
  const effectiveNatH = photo ? (swapAxes ? photo.width : photo.height) : 1;

  const padding = isFullscreen ? 24 : 48;
  const availW = Math.max(100, stageSize.width - padding * 2);
  const availH = Math.max(100, stageSize.height - padding * 2);
  const computedFitScale = Math.min(availW / effectiveNatW, availH / effectiveNatH, 1.0);

  useEffect(() => {
    if (photo) {
      onFitScaleChange(computedFitScale);
    }
  }, [computedFitScale, photo, onFitScaleChange]);

  const activeScale = fitMode === 'fit' ? computedFitScale : zoom;
  const isCustomZoom = fitMode === 'custom';

  // Native non-passive wheel listener for responsive zoom-to-cursor
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const handleWheel = (e: WheelEvent) => {
      if (!photo) return;
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      onWheelZoom(e.deltaY, cx, cy);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, [photo, onWheelZoom]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!photo || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFullscreen) {
      setFsHudVisible(e.clientY < 72);
    }
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    onPanChange({
      x: dragOriginRef.current.panX + dx,
      y: dragOriginRef.current.panY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
      dragOriginRef.current = null;
    }
  };

  const transformCss = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${activeScale}) rotate(${transform.rotation}deg) scaleX(${
    transform.flipH ? -1 : 1
  }) scaleY(${transform.flipV ? -1 : 1})`;

  return (
    <main
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={onDoubleClickToggle}
      className={`relative flex-1 bg-[#0D0D0D] overflow-hidden flex items-center justify-center select-none group ${
        photo ? (isDragging ? 'cursor-grabbing' : isCustomZoom ? 'cursor-grab' : 'cursor-default') : ''
      }`}
    >
      {/* Fullscreen Minimal Top Hover Bar */}
      {isFullscreen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-30 h-12 px-5 flex items-center justify-between bg-gradient-to-b from-black/85 via-black/50 to-transparent transition-opacity duration-150 ${
            fsHudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2 text-[12px] text-[#B5B5B5]">
            <span className="text-[#F2F2F2] font-medium">{photo?.name ?? 'LumaRAW'}</span>
            {photo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {String(activeIndex + 1).padStart(2, '0')} / {String(totalVisible).padStart(2, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#E5A93C]">{Math.round(activeScale * 100)}%</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  {zoomLockMode === 'lock' ? (
                    <Lock className="w-3 h-3 text-[#E5A93C]" />
                  ) : (
                    <Unlock className="w-3 h-3" />
                  )}
                  {zoomLockMode === 'lock' ? 'Zoom Locked' : 'Auto-Fit'}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onExitFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-[#1C1C1C]/90 hover:bg-[#262626] text-[#F2F2F2] border border-[#363636] rounded transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Exit Fullscreen (F11)</span>
          </button>
        </div>
      )}

      {/* Main Photograph Surface */}
      {photo && !imgError ? (
        <img
          key={photo.id}
          src={photo.src}
          alt={photo.name}
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={(e) => onImageElementLoaded(e.currentTarget)}
          onError={() => setImgError(true)}
          style={{
            transform: transformCss,
            imageRendering: activeScale >= 4 ? 'pixelated' : 'auto',
          }}
          className={`max-w-none will-change-transform ${
            isDragging ? '' : 'transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'
          }`}
        />
      ) : photo && imgError ? (
        <div className="flex flex-col items-center gap-3 p-8 bg-[#141414] border border-[#262626] rounded-lg max-w-md text-center">
          <ImageOff className="w-8 h-8 text-[#828282]" />
          <p className="text-[14px] font-medium text-[#F2F2F2]">{photo.name}</p>
          <p className="text-[12px] text-[#828282]">
            Unable to render image buffer in browser canvas. Try opening in the bundled native Rust egui desktop viewer.
          </p>
        </div>
      ) : (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex flex-col items-center gap-4 p-10 bg-[#141414] border border-[#262626] rounded-lg max-w-md text-center"
        >
          <FolderOpen className="w-9 h-9 text-[#828282]" />
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-semibold text-[#F2F2F2]">
              {hasAnyPhotos ? 'No photos match current filter' : 'Open a local folder to begin'}
            </h2>
            <p className="text-[13px] text-[#828282] leading-relaxed">
              {hasAnyPhotos
                ? 'Lower the star rating filter or switch format filter back to All.'
                : 'Drag and drop a folder or camera RAW files (.DNG, .CR2, .NEF, .ARW, .RAF, .ORF, .RW2) anywhere on this canvas.'}
            </p>
          </div>
          {hasAnyPhotos ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2 text-[12px] font-semibold bg-[#E5A93C] text-[#0D0D0D] rounded hover:bg-[#EEB852] transition-colors"
            >
              Show All Photos
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenFolder}
              className="px-4 py-2 text-[12px] font-semibold bg-[#E5A93C] text-[#0D0D0D] rounded hover:bg-[#EEB852] transition-colors"
            >
              Open Local Folder
            </button>
          )}
        </div>
      )}

      {/* Subtle Previous / Next Edge Navigation Controls */}
      {totalVisible > 1 && (
        <>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onPrev}
            aria-label="Previous image (Left Arrow)"
            title="Previous Image (←)"
            className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center rounded-md bg-[#141414]/80 border border-[#262626] text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onNext}
            aria-label="Next image (Right Arrow)"
            title="Next Image (→)"
            className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center rounded-md bg-[#141414]/80 border border-[#262626] text-[#B5B5B5] hover:text-[#F2F2F2] hover:bg-[#1C1C1C] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Subtle Bottom-Left Zoom Readout when Zoomed In or Out */}
      {photo && isCustomZoom && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-4 z-20 px-2.5 py-1 bg-[#141414]/85 border border-[#262626] rounded text-[11px] font-mono-tabular text-[#B5B5B5] flex items-center gap-2 pointer-events-none"
        >
          <span className="text-[#E5A93C]">{Math.round(activeScale * 100)}%</span>
          <span aria-hidden="true">·</span>
          <span>Arrows pan (Shift fine)</span>
          <span aria-hidden="true">·</span>
          <span>Ctrl+←/→ switch</span>
          <span aria-hidden="true">·</span>
          <span>Esc fit</span>
        </div>
      )}

      {/* Decoding overlay */}
      {isDecoding && (
        <div className="absolute inset-0 z-30 bg-[#0D0D0D]/75 flex items-center justify-center">
          <div className="px-5 py-3 bg-[#141414] border border-[#262626] rounded text-[13px] text-[#F2F2F2]">
            Decoding local files offline…
          </div>
        </div>
      )}

      {/* Drag & Drop Target Overlay */}
      {isDragOver && (
        <div className="absolute inset-3 z-40 rounded-lg border-2 border-dashed border-[#E5A93C] bg-[#0D0D0D]/90 flex flex-col items-center justify-center gap-2 pointer-events-none">
          <FolderOpen className="w-8 h-8 text-[#E5A93C]" />
          <p className="text-[15px] font-semibold text-[#F2F2F2]">Drop local photos or RAW files</p>
          <p className="text-[12px] text-[#828282]">
            Processed 100% locally in memory — zero uploads, zero internet required
          </p>
        </div>
      )}
    </main>
  );
};
