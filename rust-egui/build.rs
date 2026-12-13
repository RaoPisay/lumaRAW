use std::env;
use std::fs;
use std::path::PathBuf;

fn alpha_blend(dst: &mut [u8; 4], src: [u8; 3], alpha: f32) {
    let a = alpha.clamp(0.0, 1.0);
    if a <= 0.0 {
        return;
    }
    for c in 0..3 {
        dst[c] = (src[c] as f32 * a + dst[c] as f32 * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
    }
    dst[3] = ((a + (dst[3] as f32 / 255.0) * (1.0 - a)) * 255.0)
        .round()
        .clamp(0.0, 255.0) as u8;
}

fn triangle_sdf(px: f32, py: f32, a: (f32, f32), b: (f32, f32), c: (f32, f32)) -> f32 {
    let edges = [(a, b), (b, c), (c, a)];
    let area_sign = ((b.0 - a.0) * (c.1 - a.1) - (b.1 - a.1) * (c.0 - a.0)).signum();
    let mut max_signed = f32::NEG_INFINITY;

    for ((x1, y1), (x2, y2)) in edges {
        let ex = x2 - x1;
        let ey = y2 - y1;
        let len = (ex * ex + ey * ey).sqrt().max(1e-6);
        let d = area_sign * ((px - x1) * ey - (py - y1) * ex) / len;
        if d > max_signed {
            max_signed = d;
        }
    }
    max_signed
}

/// Renders the round 6-color circular-cut ring + inner square gallery icon for Windows .ico embedding.
fn render_app_icon_rgba(size: u32) -> Vec<u8> {
    let mut pixels = vec![0u8; (size * size * 4) as usize];
    let scale = size as f32 / 32.0;

    // 6-segment palette: Blue, Red, Yellow, Blue, Green, Red
    const SEGMENT_COLORS: [[u8; 3]; 6] = [
        [0x42, 0x85, 0xF4],
        [0xEA, 0x43, 0x35],
        [0xFB, 0xBC, 0x05],
        [0x42, 0x85, 0xF4],
        [0x34, 0xA8, 0x53],
        [0xEA, 0x43, 0x35],
    ];

    let aa = (1.0 / scale).max(0.18);

    for y in 0..size {
        for x in 0..size {
            let ux = (x as f32 + 0.5) / scale;
            let uy = (y as f32 + 0.5) / scale;
            let dx = ux - 16.0;
            let dy = uy - 16.0;
            let r = (dx * dx + dy * dy).sqrt();

            let mut px = [0u8, 0, 0, 0];

            let disc_cov = ((15.0 - r) / aa + 0.5).clamp(0.0, 1.0);
            if disc_cov > 0.0 {
                px = [0x14, 0x14, 0x14, (disc_cov * 255.0).round() as u8];

                let ring_sdf = (r - 12.2).abs() - 1.3;
                let ring_cov = ((-ring_sdf) / aa + 0.5).clamp(0.0, 1.0);
                if ring_cov > 0.0 && r > 1.0 {
                    let deg = (dx.atan2(-dy).to_degrees() + 360.0) % 360.0;
                    let sector = ((deg / 60.0).floor() as usize).min(5);
                    let local_deg = deg - (sector as f32) * 60.0;

                    let dist_from_start = (local_deg - 5.0).to_radians() * r;
                    let dist_from_end = (55.0 - local_deg).to_radians() * r;
                    let cut_cov = (dist_from_start.min(dist_from_end) / aa + 0.5).clamp(0.0, 1.0);

                    let seg_alpha = ring_cov * cut_cov * disc_cov;
                    if seg_alpha > 0.0 {
                        alpha_blend(&mut px, SEGMENT_COLORS[sector], seg_alpha);
                    }
                }

                let qx = dx.abs() - 4.2;
                let qy = dy.abs() - 4.2;
                let box_sdf =
                    (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt() + qx.max(qy).min(0.0) - 2.2;

                let inner_fill_cov = ((-box_sdf) / aa + 0.5).clamp(0.0, 1.0);
                if inner_fill_cov > 0.0 {
                    alpha_blend(&mut px, [0x18, 0x18, 0x18], inner_fill_cov);

                    let sun_r = ((ux - 13.2).powi(2) + (uy - 13.2).powi(2)).sqrt();
                    let sun_cov = ((1.25 - sun_r) / aa + 0.5).clamp(0.0, 1.0);

                    let left_mtn = triangle_sdf(ux, uy, (10.7, 20.4), (14.1, 16.4), (17.4, 20.4));
                    let right_mtn = triangle_sdf(ux, uy, (15.3, 20.4), (18.5, 15.5), (21.3, 20.4));
                    let mtn_sdf = left_mtn.min(right_mtn);
                    let mtn_cov = ((-mtn_sdf) / aa + 0.5).clamp(0.0, 1.0);

                    let clip_cov = ((-box_sdf - 0.8) / aa + 0.5).clamp(0.0, 1.0);
                    let sym_cov = sun_cov.max(mtn_cov) * clip_cov;
                    if sym_cov > 0.0 {
                        alpha_blend(&mut px, [0xF2, 0xF2, 0xF2], sym_cov);
                    }
                }

                let border_sdf = box_sdf.abs() - 0.675;
                let border_cov = ((-border_sdf) / aa + 0.5).clamp(0.0, 1.0);
                if border_cov > 0.0 {
                    alpha_blend(&mut px, [0xF2, 0xF2, 0xF2], border_cov);
                }
            }

            let idx = ((y * size + x) * 4) as usize;
            pixels[idx..idx + 4].copy_from_slice(&px);
        }
    }
    pixels
}

/// Encodes a 32-bit BGRA DIB image entry for a standard Windows .ico container.
fn encode_dib_entry(size: u32, rgba: &[u8]) -> Vec<u8> {
    let row_mask_bytes = (((size + 31) / 32) * 4) as usize;
    let mask_size = row_mask_bytes * size as usize;
    let pixel_bytes = (size * size * 4) as usize;

    let mut out = Vec::with_capacity(40 + pixel_bytes + mask_size);
    // BITMAPINFOHEADER (40 bytes)
    out.extend_from_slice(&40u32.to_le_bytes()); // biSize
    out.extend_from_slice(&(size as i32).to_le_bytes()); // biWidth
    out.extend_from_slice(&((size * 2) as i32).to_le_bytes()); // biHeight (XOR + AND)
    out.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    out.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
    out.extend_from_slice(&0u32.to_le_bytes()); // biCompression (BI_RGB)
    out.extend_from_slice(&((pixel_bytes + mask_size) as u32).to_le_bytes()); // biSizeImage
    out.extend_from_slice(&0i32.to_le_bytes()); // biXPelsPerMeter
    out.extend_from_slice(&0i32.to_le_bytes()); // biYPelsPerMeter
    out.extend_from_slice(&0u32.to_le_bytes()); // biClrUsed
    out.extend_from_slice(&0u32.to_le_bytes()); // biClrImportant

    // Bottom-up BGRA pixel rows
    for y in (0..size).rev() {
        for x in 0..size {
            let idx = ((y * size + x) * 4) as usize;
            out.push(rgba[idx + 2]); // B
            out.push(rgba[idx + 1]); // G
            out.push(rgba[idx]); // R
            out.push(rgba[idx + 3]); // A
        }
    }

    // 1-bit AND mask (all zeros since 32-bit alpha channel is provided)
    out.resize(out.len() + mask_size, 0u8);
    out
}

/// Builds a multi-resolution Windows .ico (16, 32, 48, 256px) completely offline in pure Rust.
fn build_multi_res_ico() -> Vec<u8> {
    const SIZES: [u32; 4] = [16, 32, 48, 256];
    let entries: Vec<(u32, Vec<u8>)> = SIZES
        .iter()
        .map(|&s| (s, encode_dib_entry(s, &render_app_icon_rgba(s))))
        .collect();

    let count = entries.len() as u16;
    let mut ico = Vec::new();
    // ICONDIR header (6 bytes)
    ico.extend_from_slice(&0u16.to_le_bytes()); // Reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // Type = 1 (ICO)
    ico.extend_from_slice(&count.to_le_bytes());

    let mut offset = 6u32 + (entries.len() as u32) * 16;
    for (size, data) in &entries {
        let dim = if *size >= 256 { 0u8 } else { *size as u8 };
        ico.push(dim); // bWidth
        ico.push(dim); // bHeight
        ico.push(0); // bColorCount
        ico.push(0); // bReserved
        ico.extend_from_slice(&1u16.to_le_bytes()); // wPlanes
        ico.extend_from_slice(&32u16.to_le_bytes()); // wBitCount
        ico.extend_from_slice(&(data.len() as u32).to_le_bytes());
        ico.extend_from_slice(&offset.to_le_bytes());
        offset += data.len() as u32;
    }

    for (_, data) in entries {
        ico.extend_from_slice(&data);
    }

    ico
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=assets/lumaraw.ico");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let ico_bytes = build_multi_res_ico();
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR set by Cargo"));
        let out_ico = out_dir.join("lumaraw.ico");
        fs::write(&out_ico, &ico_bytes).expect("Failed to write OUT_DIR/lumaraw.ico");

        // Also mirror icon to assets/lumaraw.ico for Inno Setup & Windows shortcut creation
        if let Ok(manifest_dir) = env::var("CARGO_MANIFEST_DIR") {
            let assets_dir = PathBuf::from(manifest_dir).join("assets");
            let _ = fs::create_dir_all(&assets_dir);
            let _ = fs::write(assets_dir.join("lumaraw.ico"), &ico_bytes);
        }

        let mut res = winres::WindowsResource::new();
        res.set_icon(out_ico.to_str().expect("Valid UTF-8 icon path"));
        res.set("ProductName", "LumaRAW");
        res.set("FileDescription", "LumaRAW Offline Local RAW Image Viewer");
        res.set("LegalCopyright", "LumaRAW");
        if let Err(err) = res.compile() {
            println!("cargo:warning=Could not embed Windows icon resource: {err}");
        }
    }
}
