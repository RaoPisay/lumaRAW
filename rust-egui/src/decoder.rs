use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread;

use egui::ColorImage;
use image::{imageops::FilterType, DynamicImage, RgbImage};
use rayon::prelude::*;

use crate::metadata::{compute_histogram, read_exif, ExifMetadata, HistogramData};

pub const RAW_EXTENSIONS: &[&str] = &[
    "dng", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "orf", "rw2", "raf", "pef", "srw",
    "3fr", "fff", "iiq", "rwl",
];

pub const RASTER_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "bmp", "gif", "tif", "tiff",
];

pub fn is_raw_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| RAW_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_supported_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            let ext = e.to_ascii_lowercase();
            RAW_EXTENSIONS.contains(&ext.as_str()) || RASTER_EXTENSIONS.contains(&ext.as_str())
        })
        .unwrap_or(false)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum DecodeMode {
    NativeRaster,
    RawCfaDemosaic,
    EmbeddedRawPreview,
}

impl DecodeMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::NativeRaster => "Native Raster",
            Self::RawCfaDemosaic => "Bayer CFA Demosaic",
            Self::EmbeddedRawPreview => "Embedded RAW Preview",
        }
    }
}

pub struct DecodedFrame {
    pub path: PathBuf,
    pub color_image: ColorImage,
    pub dynamic_image: DynamicImage,
    pub exif: ExifMetadata,
    pub histogram: HistogramData,
    pub is_raw: bool,
    pub decode_mode: DecodeMode,
}

/// Applies EXIF Orientation tag (1..=8) so portrait shots open upright automatically.
fn apply_exif_orientation(img: DynamicImage, orientation: u16) -> DynamicImage {
    match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    }
}

/// Fast binary scan for the largest embedded JPEG preview inside camera RAW containers
/// (CR3, CR2, NEF, ARW, RAF, DNG, ORF, RW2). Used for instant filmstrip thumbnails and as
/// a fallback for newer camera RAW formats not yet supported by rawloader.
fn extract_largest_embedded_jpeg(bytes: &[u8]) -> Option<&[u8]> {
    let mut best: Option<(usize, usize)> = None;
    let limit = bytes.len().saturating_sub(4).min(40 * 1024 * 1024);
    let mut i = 0usize;

    while i < limit {
        if bytes[i] == 0xFF
            && bytes[i + 1] == 0xD8
            && bytes[i + 2] == 0xFF
            && matches!(bytes[i + 3], 0xE0 | 0xE1 | 0xDB | 0xC0)
        {
            let search_end = bytes.len().saturating_sub(1).min(i + 16 * 1024 * 1024);
            let mut j = i + 4096;
            while j < search_end {
                if bytes[j] == 0xFF && bytes[j + 1] == 0xD9 {
                    let len = j + 2 - i;
                    let best_len = best.map(|(s, e)| e - s).unwrap_or(0);
                    if len > best_len && len > 8192 {
                        best = Some((i, j + 2));
                    }
                    if len > 250_000 {
                        i = j;
                        break;
                    }
                }
                j += 1;
            }
        }
        i += 1;
    }

    best.map(|(s, e)| &bytes[s..e])
}

/// Multi-threaded CFA-aware camera RAW demosaicing via `rawloader` + `rayon`.
/// Handles RGGB, BGGR, GRBG, and GBRG Bayer layouts using `raw.cfa.color_at(y, x)`.
fn decode_raw_cfa(path: &Path) -> Result<DynamicImage, String> {
    let raw = rawloader::decode_file(path).map_err(|e| format!("RAW decode error: {e}"))?;
    let w = raw.width;
    let h = raw.height;
    if w < 2 || h < 2 {
        return Err("RAW image dimensions invalid".to_string());
    }

    let data: Vec<f32> = match raw.data {
        rawloader::RawImageData::Integer(ref buf) => buf.iter().map(|&v| v as f32).collect(),
        rawloader::RawImageData::Float(ref buf) => buf.clone(),
    };

    let black = raw.blacklevels[0] as f32;
    let white = (raw.whitelevels[0] as f32 - black).max(1.0);
    let wb = raw.wb_coeffs;
    let wb_norm = [
        if wb[0] > 0.0 && wb[1] > 0.0 {
            (wb[0] / wb[1]).clamp(0.5, 4.0)
        } else {
            1.0
        },
        1.0,
        if wb[2] > 0.0 && wb[1] > 0.0 {
            (wb[2] / wb[1]).clamp(0.5, 4.0)
        } else {
            1.0
        },
    ];

    let cfa = raw.cfa;
    let sample = |x: usize, y: usize| -> f32 {
        let cx = x.min(w - 1);
        let cy = y.min(h - 1);
        ((data[cy * w + cx] - black) / white).clamp(0.0, 1.0)
    };

    let to_srgb = |lin: f32| -> u8 {
        let c = lin.clamp(0.0, 1.0);
        let g = if c <= 0.0031308 {
            12.92 * c
        } else {
            1.055 * c.powf(1.0 / 2.2) - 0.055
        };
        (g * 255.0).round().clamp(0.0, 255.0) as u8
    };

    let mut rgb_buf = vec![0u8; w * h * 3];
    rgb_buf
        .par_chunks_mut(w * 3)
        .enumerate()
        .for_each(|(y, row)| {
            let ym = y.saturating_sub(1);
            let yp = (y + 1).min(h - 1);

            for x in 0..w {
                let xm = x.saturating_sub(1);
                let xp = (x + 1).min(w - 1);

                // Query actual CFA filter color at (row=y, col=x): 0=R, 2=B, 1/3=G
                let mut sums = [0.0f32; 3];
                let mut counts = [0u32; 3];

                // Center pixel + 8-neighborhood bilinear interpolation
                let center_ch = match cfa.color_at(y, x) {
                    0 => 0,
                    2 => 2,
                    _ => 1,
                };
                sums[center_ch] = sample(x, y);
                counts[center_ch] = 1;

                for &(nx, ny) in &[
                    (xm, y),
                    (xp, y),
                    (x, ym),
                    (x, yp),
                    (xm, ym),
                    (xp, ym),
                    (xm, yp),
                    (xp, yp),
                ] {
                    let nch = match cfa.color_at(ny, nx) {
                        0 => 0,
                        2 => 2,
                        _ => 1,
                    };
                    if nch != center_ch {
                        sums[nch] += sample(nx, ny);
                        counts[nch] += 1;
                    }
                }

                let r = if counts[0] > 0 { sums[0] / counts[0] as f32 } else { 0.0 };
                let g = if counts[1] > 0 { sums[1] / counts[1] as f32 } else { 0.0 };
                let b = if counts[2] > 0 { sums[2] / counts[2] as f32 } else { 0.0 };

                let i = x * 3;
                row[i] = to_srgb(r * wb_norm[0]);
                row[i + 1] = to_srgb(g * wb_norm[1]);
                row[i + 2] = to_srgb(b * wb_norm[2]);
            }
        });

    let img = RgbImage::from_raw(w as u32, h as u32, rgb_buf)
        .ok_or_else(|| "Failed to construct demosaiced RGB buffer".to_string())?;
    Ok(DynamicImage::ImageRgb8(img))
}

fn decode_raw_with_fallback(path: &Path) -> Result<(DynamicImage, DecodeMode), String> {
    match decode_raw_cfa(path) {
        Ok(img) => Ok((img, DecodeMode::RawCfaDemosaic)),
        Err(cfa_err) => {
            // Fallback for CR3 or newer vendor sensors: decode embedded full-res JPEG preview
            let bytes = fs::read(path).map_err(|e| format!("Read error: {e}"))?;
            if let Some(jpeg_slice) = extract_largest_embedded_jpeg(&bytes) {
                let img = image::load_from_memory(jpeg_slice)
                    .map_err(|e| format!("Embedded preview decode failed: {e}"))?;
                Ok((img, DecodeMode::EmbeddedRawPreview))
            } else {
                Err(cfa_err)
            }
        }
    }
}

pub fn decode_path_sync(path: &Path) -> Result<DecodedFrame, String> {
    let is_raw = is_raw_path(path);
    let exif = read_exif(path);

    let (raw_img, decode_mode) = if is_raw {
        decode_raw_with_fallback(path)?
    } else {
        let img = image::open(path).map_err(|e| format!("Image open error: {e}"))?;
        (img, DecodeMode::NativeRaster)
    };

    let dyn_img = apply_exif_orientation(raw_img, exif.orientation);
    let rgba = dyn_img.to_rgba8();
    let size = [rgba.width() as usize, rgba.height() as usize];
    let color_image = ColorImage::from_rgba_unmultiplied(size, rgba.as_raw());
    let histogram = compute_histogram(&rgba);

    Ok(DecodedFrame {
        path: path.to_path_buf(),
        color_image,
        dynamic_image: dyn_img,
        exif,
        histogram,
        is_raw,
        decode_mode,
    })
}

/// Fast thumbnail decoder for the bottom filmstrip (uses embedded JPEG preview on RAW files).
fn decode_thumbnail_sync(path: &Path) -> Result<ColorImage, String> {
    let img = if is_raw_path(path) {
        let bytes = fs::read(path).map_err(|e| format!("Read error: {e}"))?;
        if let Some(jpeg_slice) = extract_largest_embedded_jpeg(&bytes) {
            if let Ok(decoded) = image::load_from_memory(jpeg_slice) {
                decoded
            } else {
                decode_raw_cfa(path)?
            }
        } else {
            decode_raw_cfa(path)?
        }
    } else {
        image::open(path).map_err(|e| format!("Thumbnail open error: {e}"))?
    };

    let exif = read_exif(path);
    let oriented = apply_exif_orientation(img, exif.orientation);
    let thumb = oriented.resize(180, 120, FilterType::Triangle).to_rgba8();
    Ok(ColorImage::from_rgba_unmultiplied(
        [thumb.width() as usize, thumb.height() as usize],
        thumb.as_raw(),
    ))
}

/// Asynchronous LRU prefetch engine that wakes up egui immediately upon frame completion.
pub struct PrefetchEngine {
    request_tx: Sender<PathBuf>,
    result_rx: Receiver<Result<DecodedFrame, (PathBuf, String)>>,
    pub cache: HashMap<PathBuf, DecodedFrame>,
    pub errors: HashMap<PathBuf, String>,
    lru_order: VecDeque<PathBuf>,
    in_flight: HashSet<PathBuf>,
}

impl PrefetchEngine {
    pub fn new(ctx: egui::Context) -> Self {
        let (request_tx, request_rx) = mpsc::channel::<PathBuf>();
        let (result_tx, result_rx) = mpsc::channel();

        thread::spawn(move || {
            while let Ok(path) = request_rx.recv() {
                let res = decode_path_sync(&path).map_err(|err| (path, err));
                let _ = result_tx.send(res);
                ctx.request_repaint();
            }
        });

        Self {
            request_tx,
            result_rx,
            cache: HashMap::new(),
            errors: HashMap::new(),
            lru_order: VecDeque::new(),
            in_flight: HashSet::new(),
        }
    }

    pub fn request(&mut self, path: &Path) {
        if self.cache.contains_key(path) || self.in_flight.contains(path) {
            return;
        }
        self.errors.remove(path);
        self.in_flight.insert(path.to_path_buf());
        let _ = self.request_tx.send(path.to_path_buf());
    }

    pub fn is_loading(&self, path: &Path) -> bool {
        self.in_flight.contains(path)
    }

    pub fn poll(&mut self, protect_path: Option<&Path>) -> Option<PathBuf> {
        let mut loaded = None;
        while let Ok(res) = self.result_rx.try_recv() {
            match res {
                Ok(frame) => {
                    let path = frame.path.clone();
                    self.in_flight.remove(&path);
                    self.errors.remove(&path);
                    self.lru_order.retain(|p| p != &path);
                    self.lru_order.push_back(path.clone());
                    self.cache.insert(path.clone(), frame);

                    // Bounded 8-frame LRU eviction (never evicting the currently displayed photo)
                    while self.cache.len() > 8 {
                        let Some(oldest) = self.lru_order.pop_front() else {
                            break;
                        };
                        if protect_path.map(|p| p == oldest.as_path()).unwrap_or(false) {
                            self.lru_order.push_back(oldest);
                            break;
                        }
                        self.cache.remove(&oldest);
                    }
                    loaded = Some(path);
                }
                Err((path, err)) => {
                    self.in_flight.remove(&path);
                    self.errors.insert(path, err);
                }
            }
        }
        loaded
    }
}

/// Dedicated background thumbnail worker for snappy filmstrip browsing.
pub struct ThumbnailEngine {
    request_tx: Sender<PathBuf>,
    result_rx: Receiver<(PathBuf, Result<ColorImage, String>)>,
    pub textures: HashMap<PathBuf, egui::TextureHandle>,
    requested: HashSet<PathBuf>,
}

impl ThumbnailEngine {
    pub fn new(ctx: egui::Context) -> Self {
        let (request_tx, request_rx) = mpsc::channel::<PathBuf>();
        let (result_tx, result_rx) = mpsc::channel();

        thread::spawn(move || {
            while let Ok(path) = request_rx.recv() {
                let res = decode_thumbnail_sync(&path);
                let _ = result_tx.send((path, res));
                ctx.request_repaint();
            }
        });

        Self {
            request_tx,
            result_rx,
            textures: HashMap::new(),
            requested: HashSet::new(),
        }
    }

    pub fn request(&mut self, path: &Path) {
        if self.textures.contains_key(path) || self.requested.contains(path) {
            return;
        }
        self.requested.insert(path.to_path_buf());
        let _ = self.request_tx.send(path.to_path_buf());
    }

    pub fn poll(&mut self, ctx: &egui::Context) {
        while let Ok((path, res)) = self.result_rx.try_recv() {
            if let Ok(color_img) = res {
                let tex = ctx.load_texture(
                    format!("thumb:{}", path.to_string_lossy()),
                    color_img,
                    egui::TextureOptions::LINEAR,
                );
                self.textures.insert(path, tex);
            }
        }
    }

    pub fn clear(&mut self) {
        self.textures.clear();
        self.requested.clear();
    }
}
