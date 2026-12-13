use egui::IconData;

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

/// Signed distance to a counter-clockwise or clockwise triangle (negative inside).
fn triangle_sdf(px: f32, py: f32, a: (f32, f32), b: (f32, f32), c: (f32, f32)) -> f32 {
    let edges = [(a, b), (b, c), (c, a)];
    let area_sign = ((b.0 - a.0) * (c.1 - a.1) - (b.1 - a.1) * (c.0 - a.0)).signum();
    let mut max_signed = f32::NEG_INFINITY;

    for ((x1, y1), (x2, y2)) in edges {
        let ex = x2 - x1;
        let ey = y2 - y1;
        let len = (ex * ex + ey * ey).sqrt().max(1e-6);
        // Outward normal distance
        let d = area_sign * ((px - x1) * ey - (py - y1) * ex) / len;
        if d > max_signed {
            max_signed = d;
        }
    }
    max_signed
}

/// Procedurally renders LumaRAW's round app icon:
/// - Circular base disc
/// - 6 radial-cut color segments (Blue, Red, Yellow, Blue, Green, Red)
/// - Inner rounded square containing a classic gallery symbol (sun + mountains)
pub fn render_app_icon_rgba(size: u32) -> Vec<u8> {
    let mut pixels = vec![0u8; (size * size * 4) as usize];
    let scale = size as f32 / 32.0;

    // 6-segment palette: Blue, Red, Yellow, Blue, Green, Red
    const SEGMENT_COLORS: [[u8; 3]; 6] = [
        [0x42, 0x85, 0xF4], // Blue
        [0xEA, 0x43, 0x35], // Red
        [0xFB, 0xBC, 0x05], // Yellow
        [0x42, 0x85, 0xF4], // Blue
        [0x34, 0xA8, 0x53], // Green
        [0xEA, 0x43, 0x35], // Red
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

            // 1. Round darkroom disc (radius 15.0)
            let disc_cov = ((15.0 - r) / aa + 0.5).clamp(0.0, 1.0);
            if disc_cov > 0.0 {
                px = [0x14, 0x14, 0x14, (disc_cov * 255.0).round() as u8];

                // 2. Circular ring with 6 radial inner cuts (radius 10.9..13.5, 5°..55° per 60° sector)
                let ring_sdf = (r - 12.2).abs() - 1.3;
                let ring_cov = ((-ring_sdf) / aa + 0.5).clamp(0.0, 1.0);
                if ring_cov > 0.0 && r > 1.0 {
                    let deg = (dx.atan2(-dy).to_degrees() + 360.0) % 360.0;
                    let sector = ((deg / 60.0).floor() as usize).min(5);
                    let local_deg = deg - (sector as f32) * 60.0;

                    // Convert angular margin to spatial distance along arc for crisp uniform cuts
                    let dist_from_start = (local_deg - 5.0).to_radians() * r;
                    let dist_from_end = (55.0 - local_deg).to_radians() * r;
                    let cut_cov = (dist_from_start.min(dist_from_end) / aa + 0.5).clamp(0.0, 1.0);

                    let seg_alpha = ring_cov * cut_cov * disc_cov;
                    if seg_alpha > 0.0 {
                        alpha_blend(&mut px, SEGMENT_COLORS[sector], seg_alpha);
                    }
                }

                // 3. Inner rounded square frame (9.6..22.4, half-size 6.4, corner radius 2.2)
                let qx = dx.abs() - 4.2;
                let qy = dy.abs() - 4.2;
                let box_sdf =
                    (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt() + qx.max(qy).min(0.0) - 2.2;

                let inner_fill_cov = ((-box_sdf) / aa + 0.5).clamp(0.0, 1.0);
                if inner_fill_cov > 0.0 {
                    alpha_blend(&mut px, [0x18, 0x18, 0x18], inner_fill_cov);

                    // Classic gallery symbol inside inner square:
                    // Sun circle at (13.2, 13.2), r = 1.25
                    let sun_r = ((ux - 13.2).powi(2) + (uy - 13.2).powi(2)).sqrt();
                    let sun_cov = ((1.25 - sun_r) / aa + 0.5).clamp(0.0, 1.0);

                    // Left & right mountain peaks along lower edge of inner square
                    let left_mtn = triangle_sdf(ux, uy, (10.7, 20.4), (14.1, 16.4), (17.4, 20.4));
                    let right_mtn = triangle_sdf(ux, uy, (15.3, 20.4), (18.5, 15.5), (21.3, 20.4));
                    let mtn_sdf = left_mtn.min(right_mtn);
                    let mtn_cov = ((-mtn_sdf) / aa + 0.5).clamp(0.0, 1.0);

                    // Clip symbol cleanly inside the square interior
                    let clip_cov = ((-box_sdf - 0.8) / aa + 0.5).clamp(0.0, 1.0);
                    let sym_cov = sun_cov.max(mtn_cov) * clip_cov;
                    if sym_cov > 0.0 {
                        alpha_blend(&mut px, [0xF2, 0xF2, 0xF2], sym_cov);
                    }
                }

                // Crisp inner square outline (stroke width 1.35)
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

pub fn build_window_icon() -> IconData {
    let size = 128u32;
    IconData {
        rgba: render_app_icon_rgba(size),
        width: size,
        height: size,
    }
}

pub fn build_egui_logo_image(size: u32) -> egui::ColorImage {
    let rgba = render_app_icon_rgba(size);
    egui::ColorImage::from_rgba_unmultiplied([size as usize, size as usize], &rgba)
}
