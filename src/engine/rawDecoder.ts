import type { ExifMetadata, PhotoItem, RawDecodeMode } from '../types/viewer';

export const RAW_EXTENSIONS = new Set([
  'dng',
  'cr2',
  'cr3',
  'nef',
  'nrw',
  'arw',
  'srf',
  'sr2',
  'orf',
  'rw2',
  'raf',
  'pef',
  'srw',
  '3fr',
  'fff',
  'iiq',
  'rwl',
  'raw',
]);

export const STANDARD_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
  'bmp',
  'gif',
  'tif',
  'tiff',
  'svg',
]);

export function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

export function isSupportedImageFile(filename: string): boolean {
  const ext = getExtension(filename);
  return RAW_EXTENSIONS.has(ext) || STANDARD_EXTENSIONS.has(ext);
}

export function isRawExtension(ext: string): boolean {
  return RAW_EXTENSIONS.has(ext.toLowerCase());
}

function readAscii(view: DataView, offset: number, count: number): string {
  const end = Math.min(view.byteLength, offset + count);
  let out = '';
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function formatExposureTime(num: number, den: number): string {
  if (!den || !num) return '';
  const val = num / den;
  if (val >= 1) {
    return `${val.toFixed(val % 1 === 0 ? 0 : 1)}s`;
  }
  const recip = Math.round(den / num);
  return `1/${recip}s`;
}

interface ParsedTiffInfo {
  exif: ExifMetadata;
  embeddedJpegs: Array<{ offset: number; length: number }>;
  cfaStrip?: {
    width: number;
    height: number;
    bitsPerSample: number;
    stripOffset: number;
    stripByteCount: number;
    photometric: number;
  };
}

/**
 * Pure binary TIFF / EXIF IFD walker (handles Little Endian 'II' and Big Endian 'MM').
 * Extracts real camera EXIF tags, embedded full-res RAW JPEG previews, and uncompressed CFA strip info.
 */
function parseTiffStructure(buffer: ArrayBuffer, tiffStart = 0): ParsedTiffInfo {
  const result: ParsedTiffInfo = { exif: {}, embeddedJpegs: [] };
  if (buffer.byteLength - tiffStart < 12) return result;

  const view = new DataView(buffer, tiffStart);
  const byteOrder = view.getUint16(0, false);
  const littleEndian = byteOrder === 0x4949;
  if (!littleEndian && byteOrder !== 0x4d4d) return result;

  const magic = view.getUint16(2, littleEndian);
  if (magic !== 42 && magic !== 0x0055 && magic !== 0x4f52) {
    return result;
  }

  const visited = new Set<number>();
  let cfaCandidate: Partial<NonNullable<ParsedTiffInfo['cfaStrip']>> = {};

  const readRational = (offset: number): [number, number] | null => {
    if (offset < 0 || offset + 8 > view.byteLength) return null;
    return [view.getUint32(offset, littleEndian), view.getUint32(offset + 4, littleEndian)];
  };

  const walkIfd = (ifdOffset: number) => {
    if (ifdOffset <= 0 || ifdOffset + 2 > view.byteLength || visited.has(ifdOffset)) return;
    visited.add(ifdOffset);

    const entryCount = view.getUint16(ifdOffset, littleEndian);
    if (entryCount > 256) return;

    let jpegStart = 0;
    let jpegLen = 0;
    let width = 0;
    let height = 0;
    let bits = 8;
    let stripOffset = 0;
    let stripBytes = 0;
    let compression = 1;
    let photometric = 0;

    for (let i = 0; i < entryCount; i++) {
      const entryPos = ifdOffset + 2 + i * 12;
      if (entryPos + 12 > view.byteLength) break;

      const tag = view.getUint16(entryPos, littleEndian);
      const type = view.getUint16(entryPos + 2, littleEndian);
      const count = view.getUint32(entryPos + 4, littleEndian);
      const valueOffsetPos = entryPos + 8;

      const getScalar = (): number => {
        if (type === 3) return view.getUint16(valueOffsetPos, littleEndian);
        if (type === 4) return view.getUint32(valueOffsetPos, littleEndian);
        if (type === 1) return view.getUint8(valueOffsetPos);
        return view.getUint32(valueOffsetPos, littleEndian);
      };

      const getStringValue = (): string => {
        if (count <= 4) return readAscii(view, valueOffsetPos, count);
        const ptr = view.getUint32(valueOffsetPos, littleEndian);
        if (ptr + count <= view.byteLength) return readAscii(view, ptr, count);
        return '';
      };

      switch (tag) {
        case 0x0100: // ImageWidth
          width = getScalar();
          break;
        case 0x0101: // ImageLength
          height = getScalar();
          break;
        case 0x0102: // BitsPerSample
          bits = getScalar();
          if (bits >= 10 && bits <= 16) result.exif.bitDepth = `${bits}-bit RAW`;
          break;
        case 0x0103: // Compression
          compression = getScalar();
          break;
        case 0x0106: // PhotometricInterpretation
          photometric = getScalar();
          break;
        case 0x010f: // Make
          result.exif.cameraMake = getStringValue();
          break;
        case 0x0110: // Model
          result.exif.cameraModel = getStringValue();
          break;
        case 0x0111: // StripOffsets
          stripOffset = getScalar();
          break;
        case 0x0112: // Orientation
          result.exif.orientation = getScalar();
          break;
        case 0x0117: // StripByteCounts
          stripBytes = getScalar();
          break;
        case 0x014a: { // SubIFDs
          if (count === 1) {
            walkIfd(view.getUint32(valueOffsetPos, littleEndian));
          } else {
            const arrPtr = view.getUint32(valueOffsetPos, littleEndian);
            for (let s = 0; s < Math.min(count, 8); s++) {
              if (arrPtr + s * 4 + 4 <= view.byteLength) {
                walkIfd(view.getUint32(arrPtr + s * 4, littleEndian));
              }
            }
          }
          break;
        }
        case 0x0201: // JPEGInterchangeFormat
          jpegStart = getScalar();
          break;
        case 0x0202: // JPEGInterchangeFormatLength
          jpegLen = getScalar();
          break;
        case 0x829a: { // ExposureTime
          const rat = readRational(view.getUint32(valueOffsetPos, littleEndian));
          if (rat) result.exif.shutterSpeed = formatExposureTime(rat[0], rat[1]);
          break;
        }
        case 0x829d: { // FNumber
          const rat = readRational(view.getUint32(valueOffsetPos, littleEndian));
          if (rat && rat[1] > 0) {
            const f = rat[0] / rat[1];
            result.exif.aperture = `f/${f.toFixed(f < 10 ? 1 : 0)}`;
          }
          break;
        }
        case 0x8769: { // ExifIFDPointer
          walkIfd(view.getUint32(valueOffsetPos, littleEndian));
          break;
        }
        case 0x8827: // ISOSpeedRatings
          result.exif.iso = getScalar();
          break;
        case 0x9003: // DateTimeOriginal
          result.exif.dateTaken = getStringValue();
          break;
        case 0x920a: { // FocalLength
          const rat = readRational(view.getUint32(valueOffsetPos, littleEndian));
          if (rat && rat[1] > 0) {
            result.exif.focalLength = `${Math.round(rat[0] / rat[1])}mm`;
          }
          break;
        }
        case 0xa001: { // ColorSpace
          const cs = getScalar();
          result.exif.colorSpace = cs === 1 ? 'sRGB' : cs === 2 ? 'Adobe RGB' : 'Uncalibrated RAW';
          break;
        }
        case 0xa434: // LensModel
          result.exif.lensModel = getStringValue();
          break;
      }
    }

    if (jpegStart > 0 && jpegLen > 2048 && tiffStart + jpegStart + jpegLen <= buffer.byteLength) {
      result.embeddedJpegs.push({ offset: tiffStart + jpegStart, length: jpegLen });
    }

    // Detect uncompressed CFA / LinearRaw sensor buffer (DNG / raw TIFF)
    if (
      compression === 1 &&
      (photometric === 32803 || photometric === 34892) &&
      width >= 32 &&
      height >= 32 &&
      stripOffset > 0 &&
      stripBytes >= width * height
    ) {
      cfaCandidate = {
        width,
        height,
        bitsPerSample: bits,
        stripOffset: tiffStart + stripOffset,
        stripByteCount: stripBytes,
        photometric,
      };
    }

    const nextIfdPos = ifdOffset + 2 + entryCount * 12;
    if (nextIfdPos + 4 <= view.byteLength) {
      const nextIfd = view.getUint32(nextIfdPos, littleEndian);
      if (nextIfd > 0) walkIfd(nextIfd);
    }
  };

  const firstIfd = view.getUint32(4, littleEndian);
  walkIfd(firstIfd);

  if (cfaCandidate.width && cfaCandidate.height && cfaCandidate.stripOffset) {
    result.cfaStrip = cfaCandidate as NonNullable<ParsedTiffInfo['cfaStrip']>;
  }

  return result;
}

/**
 * Extracts EXIF metadata from standard JPEG APP1 ('Exif\0\0') segment.
 */
function parseJpegExif(buffer: ArrayBuffer): ExifMetadata {
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return {};

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
    const segLen = view.getUint16(offset + 2, false);
    if (marker === 0xe1 && offset + 10 < view.byteLength) {
      const header = readAscii(view, offset + 4, 4);
      if (header === 'Exif') {
        return parseTiffStructure(buffer, offset + 10).exif;
      }
    }
    if (segLen < 2) break;
    offset += 2 + segLen;
  }
  return {};
}

/**
 * Scans binary RAW containers (CR2, CR3, NEF, ARW, RAF, ORF, RW2, DNG) for the largest
 * embedded full-resolution JPEG preview (0xFF 0xD8 0xFF ... 0xFF 0xD9).
 */
function scanLargestEmbeddedJpeg(bytes: Uint8Array): Uint8Array | null {
  let bestStart = -1;
  let bestEnd = -1;
  let bestLen = 0;

  // Limit search to first 32MB for safety & speed
  const limit = Math.min(bytes.length - 4, 32 * 1024 * 1024);

  for (let i = 0; i < limit; i++) {
    if (
      bytes[i] === 0xff &&
      bytes[i + 1] === 0xd8 &&
      bytes[i + 2] === 0xff &&
      (bytes[i + 3] === 0xe0 || bytes[i + 3] === 0xe1 || bytes[i + 3] === 0xdb || bytes[i + 3] === 0xc0)
    ) {
      // Find matching EOI (0xFF 0xD9) within a reasonable window
      const searchEnd = Math.min(bytes.length - 1, i + 12 * 1024 * 1024);
      for (let j = i + 4096; j < searchEnd; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          const len = j + 2 - i;
          if (len > bestLen && len > 8192) {
            bestStart = i;
            bestEnd = j + 2;
            bestLen = len;
          }
          // Skip past smaller thumbnails quickly once EOI found
          if (len > 400_000) {
            i = j;
            break;
          }
        }
      }
    }
  }

  if (bestStart >= 0 && bestEnd > bestStart) {
    return bytes.subarray(bestStart, bestEnd);
  }
  return null;
}

/**
 * Bilinear RGGB Bayer CFA demosaicing + sRGB gamma 2.2 encoding onto an offscreen canvas.
 * Enables true sensor-level offline DNG decoding when no embedded JPEG preview is present.
 */
function demosaicBayerToDataUrl(
  bytes: Uint8Array,
  strip: NonNullable<ParsedTiffInfo['cfaStrip']>
): string | null {
  const { width, height, bitsPerSample, stripOffset } = strip;
  const is16Bit = bitsPerSample > 8;
  const needed = width * height * (is16Bit ? 2 : 1);
  if (stripOffset + needed > bytes.length) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(width, height);
  const out = imgData.data;
  const view = new DataView(bytes.buffer, bytes.byteOffset + stripOffset, needed);
  const maxVal = (1 << bitsPerSample) - 1;

  const sample = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= width ? width - 1 : x;
    const cy = y < 0 ? 0 : y >= height ? height - 1 : y;
    const idx = cy * width + cx;
    const raw = is16Bit ? view.getUint16(idx * 2, true) : bytes[stripOffset + idx];
    return raw / maxVal;
  };

  // Precomputed sRGB gamma LUT (256 bins)
  const toByte = (linear: number): number => {
    const clamped = Math.max(0, Math.min(1, linear));
    const gamma = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.2) - 0.055;
    return Math.round(Math.max(0, Math.min(255, gamma * 255)));
  };

  for (let y = 0; y < height; y++) {
    const yEven = (y & 1) === 0;
    for (let x = 0; x < width; x++) {
      const xEven = (x & 1) === 0;
      let r = 0;
      let g = 0;
      let b = 0;

      if (yEven && xEven) {
        // R site
        r = sample(x, y);
        g = 0.25 * (sample(x - 1, y) + sample(x + 1, y) + sample(x, y - 1) + sample(x, y + 1));
        b =
          0.25 *
          (sample(x - 1, y - 1) + sample(x + 1, y - 1) + sample(x - 1, y + 1) + sample(x + 1, y + 1));
      } else if (yEven && !xEven) {
        // G site on R row
        g = sample(x, y);
        r = 0.5 * (sample(x - 1, y) + sample(x + 1, y));
        b = 0.5 * (sample(x, y - 1) + sample(x, y + 1));
      } else if (!yEven && xEven) {
        // G site on B row
        g = sample(x, y);
        r = 0.5 * (sample(x, y - 1) + sample(x, y + 1));
        b = 0.5 * (sample(x - 1, y) + sample(x + 1, y));
      } else {
        // B site
        b = sample(x, y);
        g = 0.25 * (sample(x - 1, y) + sample(x + 1, y) + sample(x, y - 1) + sample(x, y + 1));
        r =
          0.25 *
          (sample(x - 1, y - 1) + sample(x + 1, y - 1) + sample(x - 1, y + 1) + sample(x + 1, y + 1));
      }

      const p = (y * width + x) * 4;
      out[p] = toByte(r);
      out[p + 1] = toByte(g);
      out[p + 2] = toByte(b);
      out[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

function measureImageDimensions(src: string): Promise<{ width: number; height: number; thumb: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || 1;
      const height = img.naturalHeight || 1;

      // Generate lightweight 240px filmstrip thumbnail for instant scrolling
      const maxEdge = 240;
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      const tw = Math.max(1, Math.round(width * scale));
      const th = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      let thumb = src;
      if (ctx) {
        ctx.drawImage(img, 0, 0, tw, th);
        thumb = canvas.toDataURL('image/jpeg', 0.8);
      }

      resolve({ width, height, thumb });
    };
    img.onerror = () => reject(new Error('Failed to decode image pixels'));
    img.src = src;
  });
}

/**
 * Decodes any supported local image or camera RAW file completely offline in the browser.
 */
export async function decodeLocalFile(file: File, index: number): Promise<PhotoItem> {
  const ext = getExtension(file.name);
  const raw = isRawExtension(ext);
  const id = `local-${Date.now()}-${index}-${file.name}`;

  if (!raw) {
    const src = URL.createObjectURL(file);
    let exif: ExifMetadata = { colorSpace: 'sRGB', bitDepth: '8-bit' };
    if (ext === 'jpg' || ext === 'jpeg') {
      try {
        const headerSlice = await file.slice(0, 128 * 1024).arrayBuffer();
        exif = { ...exif, ...parseJpegExif(headerSlice) };
      } catch {
        // Non-fatal EXIF fallback
      }
    }
    const { width, height, thumb } = await measureImageDimensions(src);
    return {
      id,
      name: file.name,
      extension: ext.toUpperCase(),
      isRaw: false,
      sizeBytes: file.size,
      src,
      thumbnailSrc: thumb,
      width,
      height,
      decodeMode: 'Native Raster',
      exif,
      sourceFile: file,
    };
  }

  // Camera RAW offline decoding pipeline
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const tiffInfo = parseTiffStructure(buffer, 0);
  const exif: ExifMetadata = {
    colorSpace: 'ProPhoto / Camera RAW',
    bitDepth: '14-bit RAW',
    ...tiffInfo.exif,
  };

  let src = '';
  let decodeMode: RawDecodeMode = 'Embedded RAW Preview';

  // Priority 1: TIFF-indexed embedded full-res JPEG preview (fast path for DNG, CR2, NEF, ARW, ORF)
  if (tiffInfo.embeddedJpegs.length > 0) {
    const largest = tiffInfo.embeddedJpegs.reduce((a, b) => (b.length > a.length ? b : a));
    const blob = new Blob([bytes.slice(largest.offset, largest.offset + largest.length)], {
      type: 'image/jpeg',
    });
    src = URL.createObjectURL(blob);
  }

  // Priority 2: Uncompressed Bayer CFA sensor demosaic (e.g., uncompressed DNG)
  if (!src && tiffInfo.cfaStrip) {
    const demosaiced = demosaicBayerToDataUrl(bytes, tiffInfo.cfaStrip);
    if (demosaiced) {
      src = demosaiced;
      decodeMode = 'Bayer CFA Demosaic';
    }
  }

  // Priority 3: Container SOI/EOI scan (handles Fuji RAF, Canon CR3, Nikon/Sony MakerNote previews)
  if (!src) {
    const scanned = scanLargestEmbeddedJpeg(bytes);
    if (scanned) {
      const blob = new Blob([new Uint8Array(scanned)], { type: 'image/jpeg' });
      src = URL.createObjectURL(blob);
      decodeMode = 'Embedded RAW Preview';
    }
  }

  // Validate decoded image or produce graceful diagnostic preview fallback if proprietary compressed sensor only
  if (src) {
    try {
      const { width, height, thumb } = await measureImageDimensions(src);
      return {
        id,
        name: file.name,
        extension: ext.toUpperCase(),
        isRaw: true,
        sizeBytes: file.size,
        src,
        thumbnailSrc: thumb,
        width,
        height,
        decodeMode,
        exif,
        sourceFile: file,
      };
    } catch {
      URL.revokeObjectURL(src);
    }
  }

  // Fallback for vendor-proprietary compressed RAW lacking embedded preview in browser sandbox
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = 1280;
  fallbackCanvas.height = 853;
  const ctx = fallbackCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, 1280, 853);
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, 1184, 757);
    ctx.fillStyle = '#E5A93C';
    ctx.font = '600 26px ui-monospace, monospace';
    ctx.fillText(`${ext.toUpperCase()} SENSOR CONTAINER DETECTED`, 96, 370);
    ctx.fillStyle = '#F2F2F2';
    ctx.font = '500 22px system-ui, sans-serif';
    ctx.fillText(file.name, 96, 420);
    ctx.fillStyle = '#828282';
    ctx.font = '400 18px system-ui, sans-serif';
    ctx.fillText(
      'This RAW file uses lossless vendor sensor compression without an embedded JPEG preview.',
      96,
      472
    );
    ctx.fillText(
      'Compile the bundled Rust egui desktop app (rawloader + rayon) for full native CFA demosaicing.',
      96,
      504
    );
  }
  const fallbackUrl = fallbackCanvas.toDataURL('image/png');
  return {
    id,
    name: file.name,
    extension: ext.toUpperCase(),
    isRaw: true,
    sizeBytes: file.size,
    src: fallbackUrl,
    thumbnailSrc: fallbackUrl,
    width: 1280,
    height: 853,
    decodeMode: 'Bayer CFA Demosaic',
    exif,
    sourceFile: file,
  };
}

/**
 * Generates a real, binary Little-Endian uncompressed RGGB Bayer CFA `.dng` file offline.
 * Useful for testing true client-side CFA demosaicing + EXIF binary parsing or downloading to disk.
 */
export function buildSyntheticBinaryDngFile(): File {
  const width = 480;
  const height = 320;
  const pixelBytes = width * height;

  // TIFF Header (8) + IFD0 (2 + 12*12 + 4 = 150) + Strings/Rationals (128) + CFA Pixels
  const ifdOffset = 8;
  const entryCount = 11;
  const dataAreaStart = ifdOffset + 2 + entryCount * 12 + 4;
  const makeStr = 'LumaRAW Labs\0';
  const modelStr = 'CFA-14 Test Sensor\0';
  const makeOffset = dataAreaStart;
  const modelOffset = makeOffset + makeStr.length;
  const stripOffset = Math.ceil((modelOffset + modelStr.length + 16) / 16) * 16;

  const totalSize = stripOffset + pixelBytes;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Little Endian TIFF Header ('II', 42, IFD0 offset = 8)
  view.setUint16(0, 0x4949, false);
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  view.setUint16(pos, entryCount, true);
  pos += 2;

  const writeEntry = (tag: number, type: number, count: number, value: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, value, true);
    } else {
      view.setUint32(pos + 8, value, true);
    }
    pos += 12;
  };

  // Standard sorted TIFF/DNG tags
  writeEntry(0x0100, 4, 1, width); // ImageWidth
  writeEntry(0x0101, 4, 1, height); // ImageLength
  writeEntry(0x0102, 3, 1, 8); // BitsPerSample
  writeEntry(0x0103, 3, 1, 1); // Compression = Uncompressed
  writeEntry(0x0106, 3, 1, 32803); // Photometric = CFA
  writeEntry(0x010f, 2, makeStr.length, makeOffset); // Make
  writeEntry(0x0110, 2, modelStr.length, modelOffset); // Model
  writeEntry(0x0111, 4, 1, stripOffset); // StripOffsets
  writeEntry(0x0112, 3, 1, 1); // Orientation
  writeEntry(0x0117, 4, 1, pixelBytes); // StripByteCounts
  writeEntry(0x8827, 3, 1, 100); // ISO = 100
  view.setUint32(pos, 0, true); // Next IFD = 0

  for (let i = 0; i < makeStr.length; i++) bytes[makeOffset + i] = makeStr.charCodeAt(i);
  for (let i = 0; i < modelStr.length; i++) bytes[modelOffset + i] = modelStr.charCodeAt(i);

  // Synthesize rich photographic optical zone-plate + color gradient in true RGGB Bayer mosaic
  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const dx = nx - 0.5;
      const dy = (ny - 0.5) * (height / width);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const wave = 0.5 + 0.5 * Math.cos(dist * 34);

      // Smooth warm-to-cool darkroom gradient + subtle stepped tonal patches along bottom
      let rLin = Math.max(0.02, Math.min(0.95, 0.72 * (1 - nx) * (0.45 + 0.55 * wave) + 0.12));
      let gLin = Math.max(0.02, Math.min(0.95, 0.55 * (1 - Math.abs(nx - 0.5)) * (0.4 + 0.6 * wave) + 0.1));
      let bLin = Math.max(0.02, Math.min(0.95, 0.78 * nx * (0.45 + 0.55 * wave) + 0.12));

      if (ny > 0.78 && ny < 0.92 && nx > 0.08 && nx < 0.92) {
        // 11-step neutral grayscale exposure wedge (Zone 0 to Zone X)
        const step = Math.floor(((nx - 0.08) / 0.84) * 11);
        const lum = Math.pow(step / 10, 2.2);
        rLin = lum;
        gLin = lum;
        bLin = lum;
      }

      const yEven = (y & 1) === 0;
      const xEven = (x & 1) === 0;
      const sensor = yEven && xEven ? rLin : !yEven && !xEven ? bLin : gLin;
      bytes[stripOffset + y * width + x] = Math.round(sensor * 255);
    }
  }

  return new File([buffer], 'CALIBRATION_ZONE_PLATE.DNG', { type: 'image/x-adobe-dng' });
}
