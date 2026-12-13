use std::fs::{self, File};
use std::io::BufWriter;
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageFormat};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ImageTransform {
    pub rotation: u16, // 0, 90, 180, 270
    pub flip_h: bool,
    pub flip_v: bool,
}

impl ImageTransform {
    pub fn rotate_cw(&mut self) {
        self.rotation = (self.rotation + 90) % 360;
    }

    pub fn rotate_ccw(&mut self) {
        self.rotation = (self.rotation + 270) % 360;
    }

    pub fn is_identity(&self) -> bool {
        self.rotation == 0 && !self.flip_h && !self.flip_v
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExportFormat {
    Png,
    Jpeg,
    WebP,
    Tiff,
}

impl ExportFormat {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::WebP => "webp",
            Self::Tiff => "tiff",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Png => "PNG (Lossless)",
            Self::Jpeg => "JPEG",
            Self::WebP => "WebP",
            Self::Tiff => "TIFF",
        }
    }
}

pub fn output_dimensions(width: u32, height: u32, tf: ImageTransform) -> (u32, u32) {
    if tf.rotation == 90 || tf.rotation == 270 {
        (height, width)
    } else {
        (width, height)
    }
}

pub fn apply_transforms(source: &DynamicImage, tf: ImageTransform) -> DynamicImage {
    let mut out = match tf.rotation {
        90 => source.rotate90(),
        180 => source.rotate180(),
        270 => source.rotate270(),
        _ => source.clone(),
    };
    if tf.flip_h {
        out = out.fliph();
    }
    if tf.flip_v {
        out = out.flipv();
    }
    out
}

pub struct ExportResult {
    pub destination: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
}

/// Opens a native OS save dialog and writes the rotated/flipped image directly to local disk.
pub fn export_to_disk(
    source: &DynamicImage,
    tf: ImageTransform,
    default_stem: &str,
    format: ExportFormat,
    jpeg_quality: u8,
) -> Result<Option<ExportResult>, String> {
    let ext = format.extension();
    let Some(target) = rfd::FileDialog::new()
        .set_file_name(format!("{default_stem}_edited.{ext}"))
        .add_filter(format.label(), &[ext])
        .add_filter("PNG Image", &["png"])
        .add_filter("JPEG Image", &["jpg", "jpeg"])
        .add_filter("WebP Image", &["webp"])
        .add_filter("TIFF Image", &["tif", "tiff"])
        .save_file()
    else {
        return Ok(None);
    };

    let baked = apply_transforms(source, tf);
    let width = baked.width();
    let height = baked.height();
    let resolved_format = detect_format(&target, format);

    match resolved_format {
        ExportFormat::Jpeg => {
            let file = File::create(&target).map_err(|e| format!("Could not create file: {e}"))?;
            let mut writer = BufWriter::new(file);
            let encoder = JpegEncoder::new_with_quality(&mut writer, jpeg_quality.clamp(60, 100));
            baked
                .to_rgb8()
                .write_with_encoder(encoder)
                .map_err(|e| format!("JPEG export failed: {e}"))?;
        }
        ExportFormat::Png => {
            baked
                .save_with_format(&target, ImageFormat::Png)
                .map_err(|e| format!("PNG export failed: {e}"))?;
        }
        ExportFormat::WebP => {
            baked
                .save_with_format(&target, ImageFormat::WebP)
                .map_err(|e| format!("WebP export failed: {e}"))?;
        }
        ExportFormat::Tiff => {
            baked
                .save_with_format(&target, ImageFormat::Tiff)
                .map_err(|e| format!("TIFF export failed: {e}"))?;
        }
    }

    let bytes = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
    Ok(Some(ExportResult {
        destination: target.display().to_string(),
        width,
        height,
        bytes,
    }))
}

fn detect_format(path: &Path, fallback: ExportFormat) -> ExportFormat {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => ExportFormat::Jpeg,
        Some("webp") => ExportFormat::WebP,
        Some("tif") | Some("tiff") => ExportFormat::Tiff,
        Some("png") => ExportFormat::Png,
        _ => fallback,
    }
}
