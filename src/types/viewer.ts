export type RotationAngle = 0 | 90 | 180 | 270;

export type ZoomLockMode = 'lock' | 'auto-fit';

export type FormatFilter = 'all' | 'raw' | 'standard';

export type RawDecodeMode = 'Native Raster' | 'Embedded RAW Preview' | 'Bayer CFA Demosaic';

export interface ExifMetadata {
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  focalLength?: string;
  aperture?: string;
  shutterSpeed?: string;
  iso?: number;
  dateTaken?: string;
  colorSpace?: string;
  bitDepth?: string;
  orientation?: number;
}

export interface PhotoTransform {
  rotation: RotationAngle;
  flipH: boolean;
  flipV: boolean;
  rating: number; // 0..5
}

export interface PhotoItem {
  id: string;
  name: string;
  extension: string;
  isRaw: boolean;
  sizeBytes: number;
  src: string;
  thumbnailSrc: string;
  width: number;
  height: number;
  decodeMode: RawDecodeMode;
  exif: ExifMetadata;
  isSample?: boolean;
  sourceFile?: File;
}

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxBin: number;
  shadowClipPct: number;
  highlightClipPct: number;
  meanLuma: number;
}

export interface ExportOptions {
  format: 'image/png' | 'image/jpeg' | 'image/webp';
  quality: number; // 0.6..1.0
  filename: string;
}

export interface RustProjectFile {
  path: string;
  language: 'rust' | 'toml' | 'markdown' | 'powershell' | 'batch' | 'shell' | 'inno' | 'yaml';
  summary: string;
  content: string;
}
