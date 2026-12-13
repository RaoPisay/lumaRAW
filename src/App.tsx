/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { ImageCanvas } from './components/ImageCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { FilmstripBar } from './components/FilmstripBar';
import { ExportModal } from './components/ExportModal';
import { RustProjectModal } from './components/RustProjectModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { INITIAL_SAMPLE_PHOTOS, createDecodedBinaryDngSample } from './data/sampleLibrary';
import {
  buildSyntheticBinaryDngFile,
  decodeLocalFile,
  isSupportedImageFile,
} from './engine/rawDecoder';
import { computeHistogramFromImage } from './engine/histogram';
import type {
  FormatFilter,
  HistogramData,
  PhotoItem,
  PhotoTransform,
  RotationAngle,
  ZoomLockMode,
} from './types/viewer';

const STORAGE_PREFS_KEY = 'lumaraw.prefs.v1';
const STORAGE_TRANSFORMS_KEY = 'lumaraw.transforms.v1';

const DEFAULT_TRANSFORM: PhotoTransform = {
  rotation: 0,
  flipH: false,
  flipV: false,
  rating: 0,
};

interface StoredPrefs {
  zoomLockMode: ZoomLockMode;
  showInspector: boolean;
  showFilmstrip: boolean;
  slideshowIntervalSec: number;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      return {
        zoomLockMode: parsed.zoomLockMode === 'lock' ? 'lock' : 'auto-fit',
        showInspector: parsed.showInspector ?? true,
        showFilmstrip: parsed.showFilmstrip ?? true,
        slideshowIntervalSec: parsed.slideshowIntervalSec ?? 3,
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return {
    zoomLockMode: 'auto-fit',
    showInspector: true,
    showFilmstrip: true,
    slideshowIntervalSec: 3,
  };
}

function loadTransforms(): Record<string, PhotoTransform> {
  try {
    const raw = localStorage.getItem(STORAGE_TRANSFORMS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, PhotoTransform>;
  } catch {
    // Ignore storage access errors
  }
  return {
    'sample-alpine-dng': { rotation: 0, flipH: false, flipV: false, rating: 5 },
    'sample-brutalist-dng': { rotation: 0, flipH: false, flipV: false, rating: 4 },
    'sample-coast-nef': { rotation: 0, flipH: false, flipV: false, rating: 5 },
  };
}

function naturalSortFiles(files: File[]): File[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...files].sort((a, b) => collator.compare(a.name, b.name));
}

async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items || []);
  const collected: File[] = [];

  const readEntry = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      await new Promise<void>((resolve) => {
        (entry as FileSystemFileEntry).file(
          (f) => {
            if (isSupportedImageFile(f.name)) collected.push(f);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const readBatch = (): Promise<FileSystemEntry[]> =>
        new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));

      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await readEntry(child);
        }
        batch = await readBatch();
      }
    }
  };

  let usedEntries = false;
  for (const item of items) {
    const webkitEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })
      .webkitGetAsEntry?.();
    if (webkitEntry) {
      usedEntries = true;
      await readEntry(webkitEntry);
    }
  }

  if (!usedEntries) {
    for (const file of Array.from(dataTransfer.files || [])) {
      if (isSupportedImageFile(file.name)) collected.push(file);
    }
  }

  return naturalSortFiles(collected);
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  const [photos, setPhotos] = useState<PhotoItem[]>(INITIAL_SAMPLE_PHOTOS);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(INITIAL_SAMPLE_PHOTOS[0].id);
  const [transforms, setTransforms] = useState<Record<string, PhotoTransform>>(loadTransforms);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);

  // Viewport & zoom/pan state
  const [zoom, setZoom] = useState<number>(1);
  const [fitScale, setFitScale] = useState<number>(1);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 1000,
    height: 640,
  });
  const [fitMode, setFitMode] = useState<'fit' | 'custom'>('fit');
  const [zoomLockMode, setZoomLockMode] = useState<ZoomLockMode>(initialPrefs.zoomLockMode);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Filters, panels, slideshow, modals
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [minRatingFilter, setMinRatingFilter] = useState<number>(0);
  const [showInspector, setShowInspector] = useState<boolean>(initialPrefs.showInspector);
  const [showFilmstrip, setShowFilmstrip] = useState<boolean>(initialPrefs.showFilmstrip);
  const [slideshowActive, setSlideshowActive] = useState<boolean>(false);
  const [slideshowIntervalSec, setSlideshowIntervalSec] = useState<number>(
    initialPrefs.slideshowIntervalSec
  );
  const [activeModal, setActiveModal] = useState<'none' | 'rust' | 'export' | 'shortcuts'>('none');

  // Intake & transient toast state
  const [isDecoding, setIsDecoding] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Append genuine binary Bayer CFA `.DNG` sample decoded offline on startup
  useEffect(() => {
    let cancelled = false;
    createDecodedBinaryDngSample()
      .then((dngSample) => {
        if (cancelled) return;
        setPhotos((prev) => {
          if (prev.some((p) => p.id === dngSample.id || !p.isSample)) return prev;
          return [...prev, dngSample];
        });
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist user preferences & per-photo transforms locally
  useEffect(() => {
    try {
      const prefs: StoredPrefs = {
        zoomLockMode,
        showInspector,
        showFilmstrip,
        slideshowIntervalSec,
      };
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [zoomLockMode, showInspector, showFilmstrip, slideshowIntervalSec]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TRANSFORMS_KEY, JSON.stringify(transforms));
    } catch {
      // Ignore storage quota errors
    }
  }, [transforms]);

  // Cleanup local Object URLs on unmount
  useEffect(() => {
    return () => {
      for (const u of objectUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  // Filtered photo sequence shared identically by canvas, Left/Right navigation, slideshow, and filmstrip
  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (formatFilter === 'raw' && !p.isRaw) return false;
      if (formatFilter === 'standard' && p.isRaw) return false;
      const rating = transforms[p.id]?.rating ?? 0;
      if (rating < minRatingFilter) return false;
      return true;
    });
  }, [photos, formatFilter, minRatingFilter, transforms]);

  const activeIndex = useMemo(() => {
    if (filteredPhotos.length === 0) return -1;
    const idx = filteredPhotos.findIndex((p) => p.id === activePhotoId);
    return idx >= 0 ? idx : 0;
  }, [filteredPhotos, activePhotoId]);

  const activePhoto: PhotoItem | null =
    activeIndex >= 0 ? filteredPhotos[activeIndex] ?? null : null;

  const activeTransform: PhotoTransform = activePhoto
    ? transforms[activePhoto.id] ?? DEFAULT_TRANSFORM
    : DEFAULT_TRANSFORM;

  // Keep activePhotoId aligned when filter changes
  useEffect(() => {
    if (filteredPhotos.length === 0) {
      setActivePhotoId(null);
      setHistogram(null);
    } else if (!filteredPhotos.some((p) => p.id === activePhotoId)) {
      setActivePhotoId(filteredPhotos[0].id);
    }
  }, [filteredPhotos, activePhotoId]);

  // Prefetch previous & next frames into browser memory cache for zero-lag switching
  useEffect(() => {
    if (filteredPhotos.length < 2 || activeIndex < 0) return;
    const nextIdx = (activeIndex + 1) % filteredPhotos.length;
    const prevIdx = (activeIndex - 1 + filteredPhotos.length) % filteredPhotos.length;
    const nextImg = new Image();
    nextImg.src = filteredPhotos[nextIdx].src;
    const prevImg = new Image();
    prevImg.src = filteredPhotos[prevIdx].src;
  }, [filteredPhotos, activeIndex]);

  const effectiveZoom = fitMode === 'fit' ? fitScale : zoom;

  // Clamps pan smoothly to image bounds when zoomed in, or inside stage bounds when zoomed out
  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, targetScale: number) => {
      if (!activePhoto) return nextPan;
      const swapAxes = activeTransform.rotation === 90 || activeTransform.rotation === 270;
      const renderedW = (swapAxes ? activePhoto.height : activePhoto.width) * targetScale;
      const renderedH = (swapAxes ? activePhoto.width : activePhoto.height) * targetScale;

      const maxX =
        renderedW > stageSize.width
          ? (renderedW - stageSize.width) / 2 + 24
          : Math.max(0, (stageSize.width - renderedW) / 2 - 24);
      const maxY =
        renderedH > stageSize.height
          ? (renderedH - stageSize.height) / 2 + 24
          : Math.max(0, (stageSize.height - renderedH) / 2 - 24);

      return {
        x: Math.max(-maxX, Math.min(maxX, nextPan.x)),
        y: Math.max(-maxY, Math.min(maxY, nextPan.y)),
      };
    },
    [activePhoto, activeTransform.rotation, stageSize.width, stageSize.height]
  );

  const setClampedPan = useCallback(
    (nextPan: { x: number; y: number }) => {
      setPan(clampPan(nextPan, effectiveZoom));
    },
    [clampPan, effectiveZoom]
  );

  const nudgePan = useCallback(
    (dx: number, dy: number) => {
      setPan((prev) => clampPan({ x: prev.x + dx, y: prev.y + dy }, effectiveZoom));
    },
    [clampPan, effectiveZoom]
  );

  const applyPhotoSwitch = useCallback(
    (nextId: string, forceResetToFit = false) => {
      setActivePhotoId(nextId);
      if (forceResetToFit || zoomLockMode === 'auto-fit') {
        setFitMode('fit');
        setPan({ x: 0, y: 0 });
      }
    },
    [zoomLockMode]
  );

  const stepPhoto = useCallback(
    (delta: number, forceResetToFit = false) => {
      if (filteredPhotos.length === 0) return;
      const cur = activeIndex >= 0 ? activeIndex : 0;
      const nextIdx = (cur + delta + filteredPhotos.length) % filteredPhotos.length;
      applyPhotoSwitch(filteredPhotos[nextIdx].id, forceResetToFit);
    },
    [filteredPhotos, activeIndex, applyPhotoSwitch]
  );

  const zoomByFactor = useCallback(
    (factor: number) => {
      if (!activePhoto) return;
      const base = fitMode === 'fit' ? fitScale : zoom;
      const next = Math.max(0.1, Math.min(16, base * factor));
      setFitMode('custom');
      setZoom(next);
      setPan((prev) => clampPan(prev, next));
    },
    [activePhoto, fitMode, fitScale, zoom, clampPan]
  );

  const handleWheelZoom = useCallback(
    (deltaY: number, cursorOffsetX: number, cursorOffsetY: number) => {
      if (!activePhoto) return;
      const currentScale = fitMode === 'fit' ? fitScale : zoom;
      const factor = deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextScale = Math.max(0.1, Math.min(16, currentScale * factor));
      const ratio = nextScale / currentScale;

      setFitMode('custom');
      setZoom(nextScale);
      setPan((prev) =>
        clampPan(
          {
            x: cursorOffsetX - (cursorOffsetX - prev.x) * ratio,
            y: cursorOffsetY - (cursorOffsetY - prev.y) * ratio,
          },
          nextScale
        )
      );
    },
    [activePhoto, fitMode, fitScale, zoom, clampPan]
  );

  const handleZoomFit = useCallback(() => {
    setFitMode('fit');
    setPan({ x: 0, y: 0 });
  }, []);

  const handleZoom100 = useCallback(() => {
    setFitMode('custom');
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleDoubleClickToggle = useCallback(() => {
    if (!activePhoto) return;
    if (fitMode === 'fit' || Math.abs(zoom - 1) > 0.05) {
      handleZoom100();
    } else {
      handleZoomFit();
    }
  }, [activePhoto, fitMode, zoom, handleZoom100, handleZoomFit]);

  const updateActiveTransform = useCallback(
    (updater: (prev: PhotoTransform) => PhotoTransform) => {
      if (!activePhoto) return;
      setTransforms((prev) => ({
        ...prev,
        [activePhoto.id]: updater(prev[activePhoto.id] ?? DEFAULT_TRANSFORM),
      }));
    },
    [activePhoto]
  );

  const rotateCW = useCallback(() => {
    updateActiveTransform((t) => ({
      ...t,
      rotation: ((t.rotation + 90) % 360) as RotationAngle,
    }));
    showToast('Rotated 90° CW');
  }, [updateActiveTransform, showToast]);

  const rotateCCW = useCallback(() => {
    updateActiveTransform((t) => ({
      ...t,
      rotation: ((t.rotation + 270) % 360) as RotationAngle,
    }));
    showToast('Rotated 90° CCW');
  }, [updateActiveTransform, showToast]);

  const flipH = useCallback(() => {
    updateActiveTransform((t) => ({ ...t, flipH: !t.flipH }));
    showToast('Toggled horizontal flip');
  }, [updateActiveTransform, showToast]);

  const flipV = useCallback(() => {
    updateActiveTransform((t) => ({ ...t, flipV: !t.flipV }));
    showToast('Toggled vertical flip');
  }, [updateActiveTransform, showToast]);

  const resetTransform = useCallback(() => {
    updateActiveTransform((t) => ({ ...t, rotation: 0, flipH: false, flipV: false }));
    showToast('Reset transforms');
  }, [updateActiveTransform, showToast]);

  const setStarRating = useCallback(
    (stars: number) => {
      updateActiveTransform((t) => ({ ...t, rating: stars }));
      showToast(stars === 0 ? 'Cleared rating' : `Rated ${stars} star${stars > 1 ? 's' : ''}`);
    },
    [updateActiveTransform, showToast]
  );

  const toggleZoomLock = useCallback(() => {
    setZoomLockMode((prev) => {
      const next = prev === 'lock' ? 'auto-fit' : 'lock';
      showToast(next === 'lock' ? 'Lock Zoom enabled across photos' : 'Auto-Fit enabled on photo switch');
      return next;
    });
  }, [showToast]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.requestFullscreen?.().catch(() => {
          // Sandboxed iframe fallback: visual fullscreen darkroom still engages cleanly
        });
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      return next;
    });
  }, []);

  // Sync native OS fullscreen escape back into state
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Slideshow playback timer
  useEffect(() => {
    if (!slideshowActive || filteredPhotos.length < 2) return;
    const id = window.setInterval(() => {
      stepPhoto(1);
    }, slideshowIntervalSec * 1000);
    return () => window.clearInterval(id);
  }, [slideshowActive, slideshowIntervalSec, filteredPhotos.length, stepPhoto]);

  // Global keyboard handler:
  // - Zoomed (in or out): Arrows pan clamped to bounds (Shift = fine), Ctrl+Left/Right switches photos, ESC resets to Fit.
  // - Original Fit: Left/Right switches photos directly; Ctrl+Left/Right also works anytime.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        if (activeModal !== 'none') {
          setActiveModal('none');
          return;
        }
        // Layered ESC: reset zoom & pan back to original Fit (preserving rotations & flips)
        if (fitMode === 'custom' || pan.x !== 0 || pan.y !== 0) {
          e.preventDefault();
          handleZoomFit();
          showToast('Reset to Fit');
          return;
        }
        if (isFullscreen) {
          toggleFullscreen();
          return;
        }
      }

      if (isTextInput) return;

      // F11 Fullscreen toggle
      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      // Ctrl/Cmd shortcuts: zoom +/-, Fit (0), and Ctrl + Left/Right photo navigation at any zoom
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
          e.preventDefault();
          zoomByFactor(1.25);
          return;
        }
        if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
          e.preventDefault();
          zoomByFactor(1 / 1.25);
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          handleZoomFit();
          return;
        }
        if (activeModal === 'none' && e.key === 'ArrowRight') {
          e.preventDefault();
          stepPhoto(1, true);
          return;
        }
        if (activeModal === 'none' && e.key === 'ArrowLeft') {
          e.preventDefault();
          stepPhoto(-1, true);
          return;
        }
      }

      if (activeModal !== 'none') return;

      // Plain Arrow Keys:
      // When zoomed in or zoomed out -> pan image smoothly (Shift = fine precision)
      // When at original Fit -> Left / Right switches previous / next photo
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown'
      ) {
        e.preventDefault();
        if (fitMode === 'custom') {
          const step = e.shiftKey ? 20 : 96;
          if (e.key === 'ArrowLeft') nudgePan(step, 0);
          else if (e.key === 'ArrowRight') nudgePan(-step, 0);
          else if (e.key === 'ArrowUp') nudgePan(0, step);
          else if (e.key === 'ArrowDown') nudgePan(0, -step);
          return;
        }
        if (e.key === 'ArrowRight') {
          stepPhoto(1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          stepPhoto(-1);
          return;
        }
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower === 'r') {
        e.preventDefault();
        if (e.shiftKey) rotateCCW();
        else rotateCW();
        return;
      }
      if (lower === 'h') {
        e.preventDefault();
        flipH();
        return;
      }
      if (lower === 'v') {
        e.preventDefault();
        flipV();
        return;
      }
      if (lower === 'f' || e.key === '0') {
        e.preventDefault();
        handleZoomFit();
        return;
      }
      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        handleZoom100();
        return;
      }
      if (lower === 'l') {
        e.preventDefault();
        toggleZoomLock();
        return;
      }
      if (lower === 'i') {
        e.preventDefault();
        setShowInspector((v) => !v);
        return;
      }
      if (lower === 'b') {
        e.preventDefault();
        setShowFilmstrip((v) => !v);
        return;
      }
      if (lower === 'e') {
        e.preventDefault();
        if (activePhoto) setActiveModal('export');
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setActiveModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts'));
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSlideshowActive((v) => {
          const next = !v;
          showToast(next ? `Slideshow started (${slideshowIntervalSec}s)` : 'Slideshow paused');
          return next;
        });
        return;
      }

      // Star ratings 1-5
      if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && /^[1-5]$/.test(e.key)) {
        e.preventDefault();
        const star = Number(e.key);
        setStarRating(activeTransform.rating === star ? 0 : star);
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeModal,
    activePhoto,
    activeTransform.rating,
    fitMode,
    pan.x,
    pan.y,
    isFullscreen,
    slideshowIntervalSec,
    stepPhoto,
    nudgePan,
    zoomByFactor,
    handleZoomFit,
    handleZoom100,
    rotateCW,
    rotateCCW,
    flipH,
    flipV,
    toggleZoomLock,
    toggleFullscreen,
    setStarRating,
    showToast,
  ]);

  // Decode local files or folders completely offline
  const ingestLocalFiles = useCallback(
    async (rawFiles: File[], mode: 'replace' | 'append') => {
      const supported = naturalSortFiles(rawFiles.filter((f) => isSupportedImageFile(f.name)));
      if (supported.length === 0) {
        showToast('No supported image or RAW files found');
        return;
      }

      setIsDecoding(true);
      try {
        const decoded: PhotoItem[] = [];
        for (let i = 0; i < supported.length; i++) {
          try {
            const item = await decodeLocalFile(supported[i], i);
            if (item.src.startsWith('blob:')) objectUrlsRef.current.push(item.src);
            decoded.push(item);
          } catch {
            // Skip unreadable corrupt file without crashing batch
          }
        }

        if (decoded.length === 0) {
          showToast('Could not decode selected files');
          return;
        }

        setFormatFilter('all');
        setMinRatingFilter(0);
        setFitMode('fit');
        setPan({ x: 0, y: 0 });
        setSlideshowActive(false);

        if (mode === 'replace') {
          setPhotos(decoded);
          setActivePhotoId(decoded[0].id);
        } else {
          setPhotos((prev) => {
            const base = prev.every((p) => p.isSample) ? [] : prev;
            return [...base, ...decoded];
          });
          setActivePhotoId(decoded[0].id);
        }

        const rawCount = decoded.filter((d) => d.isRaw).length;
        showToast(
          `Loaded ${decoded.length} local ${decoded.length === 1 ? 'file' : 'files'}${
            rawCount > 0 ? ` (${rawCount} RAW)` : ''
          }`
        );
      } finally {
        setIsDecoding(false);
      }
    },
    [showToast]
  );

  const handleOpenFolder = useCallback(() => {
    folderInputRef.current?.click();
  }, []);

  const handleOpenFiles = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = await extractDroppedFiles(e.dataTransfer);
    if (files.length > 0) {
      await ingestLocalFiles(files, 'replace');
    } else {
      showToast('Drop supported RAW (.DNG, .CR2, .NEF, .ARW, .RAF) or raster images');
    }
  };

  const handleImageElementLoaded = useCallback((img: HTMLImageElement) => {
    const computed = computeHistogramFromImage(img);
    setHistogram(computed);
  }, []);

  const handleDownloadSampleDng = useCallback(() => {
    const file = buildSyntheticBinaryDngFile();
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Saved CALIBRATION_ZONE_PLATE.DNG locally');
  }, [showToast]);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-screen w-screen bg-[#0D0D0D] text-[#F2F2F2] flex flex-col overflow-hidden"
    >
      {/* Hidden local file & directory pickers */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) void ingestLocalFiles(files, 'replace');
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".dng,.cr2,.cr3,.nef,.nrw,.arw,.srf,.sr2,.orf,.rw2,.raf,.pef,.srw,.3fr,.fff,.iiq,.rwl,.raw,.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif,.tif,.tiff,.svg"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) void ingestLocalFiles(files, 'append');
          e.target.value = '';
        }}
      />

      {/* Top Bar & Workspace Toolbar (hidden cleanly in F11 Fullscreen) */}
      {!isFullscreen && (
        <>
          <TopBar
            activeModal={activeModal}
            onSelectViewer={() => setActiveModal('none')}
            onOpenRustSource={() => setActiveModal('rust')}
            onOpenExport={() => activePhoto && setActiveModal('export')}
            onOpenShortcuts={() => setActiveModal('shortcuts')}
            onOpenFolder={handleOpenFolder}
          />
          <WorkspaceToolbar
            photo={activePhoto}
            activeIndex={activeIndex}
            totalVisible={filteredPhotos.length}
            transform={activeTransform}
            effectiveZoom={effectiveZoom}
            fitMode={fitMode}
            zoomLockMode={zoomLockMode}
            slideshowActive={slideshowActive}
            slideshowIntervalSec={slideshowIntervalSec}
            showInspector={showInspector}
            showFilmstrip={showFilmstrip}
            isFullscreen={isFullscreen}
            onOpenFiles={handleOpenFiles}
            onRotateCCW={rotateCCW}
            onRotateCW={rotateCW}
            onFlipH={flipH}
            onFlipV={flipV}
            onResetTransform={resetTransform}
            onZoomOut={() => zoomByFactor(1 / 1.25)}
            onZoomIn={() => zoomByFactor(1.25)}
            onZoomFit={handleZoomFit}
            onZoom100={handleZoom100}
            onToggleZoomLock={toggleZoomLock}
            onToggleSlideshow={() => setSlideshowActive((v) => !v)}
            onChangeSlideshowInterval={setSlideshowIntervalSec}
            onToggleInspector={() => setShowInspector((v) => !v)}
            onToggleFilmstrip={() => setShowFilmstrip((v) => !v)}
            onToggleFullscreen={toggleFullscreen}
          />
        </>
      )}

      {/* Main Split Stage: Darkroom Canvas + Toggleable Inspector */}
      <div className="flex-1 flex min-h-0">
        <ImageCanvas
          photo={activePhoto}
          activeIndex={activeIndex}
          totalVisible={filteredPhotos.length}
          transform={activeTransform}
          zoom={zoom}
          fitMode={fitMode}
          zoomLockMode={zoomLockMode}
          pan={pan}
          isFullscreen={isFullscreen}
          isDecoding={isDecoding}
          isDragOver={isDragOver}
          onFitScaleChange={setFitScale}
          onStageSizeChange={setStageSize}
          onPanChange={setClampedPan}
          onWheelZoom={handleWheelZoom}
          onDoubleClickToggle={handleDoubleClickToggle}
          onPrev={() => stepPhoto(-1)}
          onNext={() => stepPhoto(1)}
          onExitFullscreen={toggleFullscreen}
          onOpenFolder={handleOpenFolder}
          onResetFilters={() => {
            setFormatFilter('all');
            setMinRatingFilter(0);
          }}
          onImageElementLoaded={handleImageElementLoaded}
          hasAnyPhotos={photos.length > 0}
        />

        {showInspector && !isFullscreen && (
          <InspectorPanel
            photo={activePhoto}
            transform={activeTransform}
            histogram={histogram}
            onSetRating={setStarRating}
            onOpenExport={() => setActiveModal('export')}
            onDownloadSampleDng={handleDownloadSampleDng}
          />
        )}
      </div>

      {/* Bottom Filmstrip & Filter Bar */}
      {showFilmstrip && !isFullscreen && (
        <FilmstripBar
          photos={filteredPhotos}
          totalCount={photos.length}
          activePhotoId={activePhoto?.id ?? null}
          transforms={transforms}
          formatFilter={formatFilter}
          minRatingFilter={minRatingFilter}
          onSelectPhoto={applyPhotoSwitch}
          onChangeFormatFilter={setFormatFilter}
          onChangeMinRatingFilter={setMinRatingFilter}
        />
      )}

      {/* Subtle Floating Darkroom Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 bg-[#1C1C1C]/95 border border-[#323232] text-[12px] text-[#F2F2F2] rounded shadow-lg pointer-events-none"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      {activeModal === 'export' && (
        <ExportModal
          photo={activePhoto}
          transform={activeTransform}
          onClose={() => setActiveModal('none')}
          onExportSuccess={(msg) => showToast(msg)}
        />
      )}
      {activeModal === 'rust' && (
        <RustProjectModal
          onClose={() => setActiveModal('none')}
          onDownloaded={(msg) => showToast(msg)}
        />
      )}
      {activeModal === 'shortcuts' && <ShortcutsModal onClose={() => setActiveModal('none')} />}
    </div>
  );
}
