use std::fs::{self, File};
use std::io::BufReader;
use std::path::Path;

use exif::{In, Reader, Tag, Value};
use image::RgbaImage;

#[derive(Default, Clone)]
pub struct ExifMetadata {
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    pub lens_model: Option<String>,
    pub focal_length: Option<String>,
    pub aperture: Option<String>,
    pub shutter_speed: Option<String>,
    pub iso: Option<String>,
    pub date_taken: Option<String>,
    pub color_space: Option<String>,
    pub orientation: u16,
    pub file_size_bytes: u64,
}

#[derive(Clone)]
pub struct HistogramData {
    pub r: [u32; 256],
    pub g: [u32; 256],
    pub b: [u32; 256],
    pub luma: [u32; 256],
    pub max_bin: u32,
    pub shadow_clip_pct: f32,
    pub highlight_clip_pct: f32,
    pub mean_luma: u8,
}

pub fn read_exif(path: &Path) -> ExifMetadata {
    let mut meta = ExifMetadata {
        orientation: 1,
        file_size_bytes: fs::metadata(path).map(|m| m.len()).unwrap_or(0),
        ..Default::default()
    };

    let Ok(file) = File::open(path) else {
        return meta;
    };
    let mut reader = BufReader::new(file);
    let Ok(exif) = Reader::new().read_from_container(&mut reader) else {
        return meta;
    };

    let field_str = |tag: Tag| -> Option<String> {
        exif.get_field(tag, In::PRIMARY).map(|f| {
            f.display_value()
                .with_unit(&exif)
                .to_string()
                .trim_matches('"')
                .trim()
                .to_string()
        })
    };

    meta.camera_make = field_str(Tag::Make);
    meta.camera_model = field_str(Tag::Model);
    meta.lens_model = field_str(Tag::LensModel);
    meta.focal_length = field_str(Tag::FocalLength);
    meta.aperture = field_str(Tag::FNumber);
    meta.shutter_speed = field_str(Tag::ExposureTime);
    meta.iso = field_str(Tag::PhotographicSensitivity);
    meta.date_taken = field_str(Tag::DateTimeOriginal);
    meta.color_space = field_str(Tag::ColorSpace);

    if let Some(field) = exif.get_field(Tag::Orientation, In::PRIMARY) {
        if let Value::Short(ref vals) = field.value {
            if let Some(&o) = vals.first() {
                meta.orientation = o;
            }
        }
    }

    meta
}

pub fn compute_histogram(img: &RgbaImage) -> HistogramData {
    let mut r = [0u32; 256];
    let mut g = [0u32; 256];
    let mut b = [0u32; 256];
    let mut luma = [0u32; 256];

    let step = ((img.width() * img.height()) / 250_000).max(1) as usize;
    let mut sampled = 0u64;
    let mut shadow_clip = 0u64;
    let mut highlight_clip = 0u64;
    let mut luma_sum = 0u64;

    for pixel in img.pixels().step_by(step) {
        let [rv, gv, bv, _] = pixel.0;
        let lv = (0.2126 * rv as f32 + 0.7152 * gv as f32 + 0.0722 * bv as f32)
            .round()
            .clamp(0.0, 255.0) as usize;

        r[rv as usize] += 1;
        g[gv as usize] += 1;
        b[bv as usize] += 1;
        luma[lv] += 1;

        sampled += 1;
        luma_sum += lv as u64;
        if lv <= 3 {
            shadow_clip += 1;
        }
        if lv >= 252 {
            highlight_clip += 1;
        }
    }

    let mut max_bin = 1u32;
    for i in 2..254 {
        max_bin = max_bin.max(r[i]).max(g[i]).max(b[i]).max(luma[i]);
    }

    let denom = sampled.max(1) as f32;
    HistogramData {
        r,
        g,
        b,
        luma,
        max_bin,
        shadow_clip_pct: (shadow_clip as f32 / denom) * 100.0,
        highlight_clip_pct: (highlight_clip as f32 / denom) * 100.0,
        mean_luma: (luma_sum / sampled.max(1)).min(255) as u8,
    }
}

pub fn format_bytes(bytes: u64) -> String {
    if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    }
}
