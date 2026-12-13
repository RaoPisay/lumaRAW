use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

use eframe::egui;

use crate::decoder::{is_raw_path, is_supported_path, PrefetchEngine, ThumbnailEngine};
use crate::exporter::{
    apply_transforms, export_to_disk, output_dimensions, ExportFormat, ImageTransform,
};
use crate::icon::build_egui_logo_image;
use crate::metadata::{format_bytes, HistogramData};
use crate::single_instance::SingleInstanceGuard;
use crate::storage::{load_session, save_session, SessionData, ZoomLockMode};

const ACCENT: egui::Color32 = egui::Color32::from_rgb(0xE5, 0xA9, 0x3C);
const BG_CANVAS: egui::Color32 = egui::Color32::from_rgb(0x0D, 0x0D, 0x0D);
const BG_PANEL: egui::Color32 = egui::Color32::from_rgb(0x14, 0x14, 0x14);
const BG_ELEVATED: egui::Color32 = egui::Color32::from_rgb(0x1C, 0x1C, 0x1C);
const BORDER: egui::Color32 = egui::Color32::from_rgb(0x26, 0x26, 0x26);
const TEXT_PRIMARY: egui::Color32 = egui::Color32::from_rgb(0xF2, 0xF2, 0xF2);
const TEXT_MUTED: egui::Color32 = egui::Color32::from_rgb(0x82, 0x82, 0x82);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum FormatFilter {
    All,
    RawOnly,
    StandardOnly,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum HistogramChannel {
    Rgb,
    Luma,
    Red,
    Green,
    Blue,
}

pub struct LumaRawApp {
    files: Vec<PathBuf>,
    current_idx: usize,
    prefetch: PrefetchEngine,
    thumbnails: ThumbnailEngine,
    logo_texture: egui::TextureHandle,
    active_texture: Option<egui::TextureHandle>,
    active_tex_path: Option<PathBuf>,

    // Viewport & zoom/pan state
    zoom: f32,
    fit_to_window: bool,
    zoom_lock_mode: ZoomLockMode,
    pan: egui::Vec2,
    last_viewport_size: egui::Vec2,
    is_fullscreen: bool,

    // Per-photo transforms & star ratings (persisted locally in session.json)
    transforms: HashMap<PathBuf, ImageTransform>,
    ratings: HashMap<PathBuf, u8>,
    min_rating_filter: u8,
    format_filter: FormatFilter,

    // Panels, modals, histogram channel & slideshow
    show_inspector: bool,
    show_filmstrip: bool,
    show_export_modal: bool,
    show_shortcuts_modal: bool,
    histogram_channel: HistogramChannel,
    export_format: ExportFormat,
    export_jpeg_quality: u8,

    slideshow_active: bool,
    slideshow_interval_secs: u64,
    last_slide_tick: Instant,
    status_toast: Option<(String, Instant)>,

    // Single-instance IPC receiver, OS mutex guard & window focus/filmstrip scroll state
    incoming_rx: Option<Receiver<Option<PathBuf>>>,
    _instance_guard: Option<SingleInstanceGuard>,
    focus_pulse_frames: u8,
    scroll_filmstrip_frames: u8,
}

fn paths_equal_local(a: &Path, b: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        a.to_string_lossy()
            .eq_ignore_ascii_case(&b.to_string_lossy())
    }
    #[cfg(not(target_os = "windows"))]
    {
        a == b
    }
}

impl LumaRawApp {
    pub fn new(
        ctx: egui::Context,
        initial_path: Option<PathBuf>,
        incoming_rx: Option<Receiver<Option<PathBuf>>>,
        instance_guard: Option<SingleInstanceGuard>,
    ) -> Self {
        let session = load_session();
        let transforms = session
            .transforms
            .into_iter()
            .map(|(k, v)| (PathBuf::from(k), v))
            .collect();
        let ratings = session
            .ratings
            .into_iter()
            .map(|(k, v)| (PathBuf::from(k), v))
            .collect();

        let logo_texture = ctx.load_texture(
            "lumaraw_app_logo",
            build_egui_logo_image(64),
            egui::TextureOptions::LINEAR,
        );

        let mut app = Self {
            files: Vec::new(),
            current_idx: 0,
            prefetch: PrefetchEngine::new(ctx.clone()),
            thumbnails: ThumbnailEngine::new(ctx),
            logo_texture,
            active_texture: None,
            active_tex_path: None,
            zoom: 1.0,
            fit_to_window: true,
            zoom_lock_mode: session.zoom_lock_mode,
            pan: egui::Vec2::ZERO,
            last_viewport_size: egui::vec2(1000.0, 640.0),
            is_fullscreen: false,
            transforms,
            ratings,
            min_rating_filter: 0,
            format_filter: FormatFilter::All,
            show_inspector: session.show_inspector,
            show_filmstrip: session.show_filmstrip,
            show_export_modal: false,
            show_shortcuts_modal: false,
            histogram_channel: HistogramChannel::Rgb,
            export_format: ExportFormat::Png,
            export_jpeg_quality: 92,
            slideshow_active: false,
            slideshow_interval_secs: session.slideshow_interval_secs.clamp(2, 8),
            last_slide_tick: Instant::now(),
            status_toast: None,
            incoming_rx,
            _instance_guard: instance_guard,
            focus_pulse_frames: 0,
            scroll_filmstrip_frames: 2,
        };

        if let Some(path) = initial_path {
            app.load_path(&path);
        }
        app
    }

    fn persist_session(&self) {
        let data = SessionData {
            zoom_lock_mode: self.zoom_lock_mode,
            show_inspector: self.show_inspector,
            show_filmstrip: self.show_filmstrip,
            slideshow_interval_secs: self.slideshow_interval_secs,
            transforms: self
                .transforms
                .iter()
                .map(|(k, v)| (k.to_string_lossy().to_string(), *v))
                .collect(),
            ratings: self
                .ratings
                .iter()
                .map(|(k, v)| (k.to_string_lossy().to_string(), *v))
                .collect(),
        };
        save_session(&data);
    }

    fn filtered_indices(&self) -> Vec<usize> {
        self.files
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                let rating = self.ratings.get(*p).copied().unwrap_or(0);
                if rating < self.min_rating_filter {
                    return false;
                }
                match self.format_filter {
                    FormatFilter::All => true,
                    FormatFilter::RawOnly => is_raw_path(p),
                    FormatFilter::StandardOnly => !is_raw_path(p),
                }
            })
            .map(|(idx, _)| idx)
            .collect()
    }

    fn current_path(&self) -> Option<&PathBuf> {
        self.files.get(self.current_idx)
    }

    fn toast(&mut self, msg: impl Into<String>) {
        self.status_toast = Some((msg.into(), Instant::now()));
    }

    fn load_path(&mut self, path: &Path) {
        let dir = if path.is_dir() {
            path.to_path_buf()
        } else {
            path.parent().unwrap_or(path).to_path_buf()
        };

        let mut list: Vec<PathBuf> = fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_file() && is_supported_path(p))
            .collect();

        list.sort_by(|a, b| natord::compare(&a.to_string_lossy(), &b.to_string_lossy()));

        if list.is_empty() {
            self.toast("No supported RAW or image files found in folder");
            return;
        }

        self.current_idx = if path.is_file() {
            list.iter()
                .position(|p| paths_equal_local(p, path))
                .unwrap_or(0)
        } else {
            0
        };
        self.files = list;
        self.thumbnails.clear();
        self.active_texture = None;
        self.active_tex_path = None;
        self.format_filter = FormatFilter::All;
        self.min_rating_filter = 0;
        self.pan = egui::Vec2::ZERO;
        self.fit_to_window = true;
        self.slideshow_active = false;
        self.scroll_filmstrip_frames = 2;
        self.request_adjacent_frames();

        let raw_count = self.files.iter().filter(|p| is_raw_path(p)).count();
        self.toast(format!(
            "Loaded {} photos{}",
            self.files.len(),
            if raw_count > 0 {
                format!(" ({raw_count} RAW)")
            } else {
                String::new()
            }
        ));
    }

    /// Handles a file/folder opened from Explorer while LumaRAW is already running:
    /// switches instantaneously when already in the current folder, otherwise loads the new folder,
    /// always resetting zoom & pan to original Fit.
    fn open_from_external(&mut self, path: &Path) {
        self.show_export_modal = false;
        self.show_shortcuts_modal = false;
        self.slideshow_active = false;

        if path.is_file() {
            if let Some(existing_idx) = self.files.iter().position(|p| paths_equal_local(p, path)) {
                self.format_filter = FormatFilter::All;
                self.min_rating_filter = 0;
                self.select_index(existing_idx, true);
                return;
            }
        }
        self.load_path(path);
    }

    fn spawn_new_window(&self) {
        if let Ok(exe) = std::env::current_exe() {
            let mut cmd = std::process::Command::new(exe);
            cmd.arg("--new-window");
            if let Some(cur) = self.current_path() {
                cmd.arg(cur);
            }
            let _ = cmd.spawn();
        }
    }

    fn add_files(&mut self, picked: Vec<PathBuf>) {
        let mut added = 0usize;
        for p in picked {
            if p.is_file() && is_supported_path(&p) && !self.files.contains(&p) {
                self.files.push(p);
                added += 1;
            }
        }
        if added > 0 {
            self.files
                .sort_by(|a, b| natord::compare(&a.to_string_lossy(), &b.to_string_lossy()));
            self.current_idx = self.current_idx.min(self.files.len().saturating_sub(1));
            self.request_adjacent_frames();
            self.toast(format!("Added {added} local files"));
        }
    }

    fn request_adjacent_frames(&mut self) {
        let visible = self.filtered_indices();
        if visible.is_empty() {
            return;
        }
        let pos = visible
            .iter()
            .position(|&i| i == self.current_idx)
            .unwrap_or(0);
        let cur_idx = visible[pos];
        let next_idx = visible[(pos + 1) % visible.len()];
        let prev_idx = visible[(pos + visible.len() - 1) % visible.len()];

        let cur = self.files[cur_idx].clone();
        let next = self.files[next_idx].clone();
        let prev = self.files[prev_idx].clone();

        self.prefetch.request(&cur);
        self.prefetch.request(&next);
        self.prefetch.request(&prev);
    }

    fn select_index(&mut self, idx: usize, force_reset_fit: bool) {
        if idx >= self.files.len() {
            return;
        }
        self.current_idx = idx;
        if force_reset_fit || self.zoom_lock_mode == ZoomLockMode::AutoFit {
            self.fit_to_window = true;
            self.pan = egui::Vec2::ZERO;
        }
        self.active_tex_path = None;
        self.scroll_filmstrip_frames = 2;
        self.request_adjacent_frames();
    }

    /// Switches photo; when `force_reset_fit` is true (Ctrl+Left/Right), always returns to
    /// original Fit position so plain Left/Right immediately resume photo switching.
    fn step_photo(&mut self, delta: isize, force_reset_fit: bool) {
        let visible = self.filtered_indices();
        if visible.is_empty() {
            return;
        }
        let pos = visible
            .iter()
            .position(|&i| i == self.current_idx)
            .unwrap_or(0) as isize;
        let next_pos = (pos + delta).rem_euclid(visible.len() as isize) as usize;
        self.select_index(visible[next_pos], force_reset_fit);
    }

    fn clamp_pan(&mut self) {
        let Some(tex) = &self.active_texture else {
            return;
        };
        let draw_size = tex.size_vec2() * self.zoom;
        let vp = self.last_viewport_size;

        let max_x = if draw_size.x > vp.x {
            (draw_size.x - vp.x) * 0.5 + 24.0
        } else {
            ((vp.x - draw_size.x) * 0.5 - 24.0).max(0.0)
        };
        let max_y = if draw_size.y > vp.y {
            (draw_size.y - vp.y) * 0.5 + 24.0
        } else {
            ((vp.y - draw_size.y) * 0.5 - 24.0).max(0.0)
        };

        self.pan.x = self.pan.x.clamp(-max_x, max_x);
        self.pan.y = self.pan.y.clamp(-max_y, max_y);
    }

    fn rotate_current(&mut self, cw: bool) {
        if let Some(path) = self.current_path().cloned() {
            let tf = self.transforms.entry(path).or_default();
            if cw {
                tf.rotate_cw();
            } else {
                tf.rotate_ccw();
            }
            self.active_tex_path = None;
            self.persist_session();
            self.toast(if cw { "Rotated 90° CW" } else { "Rotated 90° CCW" });
        }
    }

    fn flip_current(&mut self, horizontal: bool) {
        if let Some(path) = self.current_path().cloned() {
            let tf = self.transforms.entry(path).or_default();
            if horizontal {
                tf.flip_h ^= true;
            } else {
                tf.flip_v ^= true;
            }
            self.active_tex_path = None;
            self.persist_session();
            self.toast(if horizontal {
                "Toggled horizontal flip"
            } else {
                "Toggled vertical flip"
            });
        }
    }

    fn reset_current_transform(&mut self) {
        if let Some(path) = self.current_path().cloned() {
            self.transforms.insert(path, ImageTransform::default());
            self.active_tex_path = None;
            self.persist_session();
            self.toast("Reset transforms");
        }
    }

    fn set_current_rating(&mut self, stars: u8) {
        if let Some(path) = self.current_path().cloned() {
            let cur = self.ratings.get(&path).copied().unwrap_or(0);
            let next = if cur == stars { 0 } else { stars };
            self.ratings.insert(path, next);
            self.persist_session();
            self.toast(if next == 0 {
                "Cleared rating".to_string()
            } else {
                format!("Rated {next} star{}", if next > 1 { "s" } else { "" })
            });
        }
    }

    fn handle_shortcuts(&mut self, ctx: &egui::Context) {
        let mut toggle_fullscreen = false;
        let mut session_dirty = false;
        let mut open_new_window = false;

        ctx.input(|i| {
            // Layered ESC: close modal -> reset zoom/pan to Fit (keep rotate/flip) -> exit F11
            if i.key_pressed(egui::Key::Escape) {
                if self.show_export_modal || self.show_shortcuts_modal {
                    self.show_export_modal = false;
                    self.show_shortcuts_modal = false;
                    return;
                }
                if !self.fit_to_window || self.pan != egui::Vec2::ZERO {
                    self.fit_to_window = true;
                    self.pan = egui::Vec2::ZERO;
                    self.toast("Reset to Fit");
                    return;
                }
                if self.is_fullscreen {
                    toggle_fullscreen = true;
                    return;
                }
            }

            // F11 Fullscreen toggle
            if i.key_pressed(egui::Key::F11) {
                toggle_fullscreen = true;
            }

            if self.show_export_modal || self.show_shortcuts_modal {
                return;
            }

            // Ctrl/Cmd shortcuts: zoom +/-, Fit (0), Ctrl+Left/Right switch + reset to Fit, Ctrl+N new window
            if i.modifiers.ctrl || i.modifiers.command {
                if i.key_pressed(egui::Key::Plus) || i.key_pressed(egui::Key::Equals) {
                    self.fit_to_window = false;
                    self.zoom = (self.zoom * 1.25).clamp(0.1, 16.0);
                    self.clamp_pan();
                }
                if i.key_pressed(egui::Key::Minus) {
                    self.fit_to_window = false;
                    self.zoom = (self.zoom / 1.25).clamp(0.1, 16.0);
                    self.clamp_pan();
                }
                if i.key_pressed(egui::Key::Num0) {
                    self.fit_to_window = true;
                    self.pan = egui::Vec2::ZERO;
                }
                if i.key_pressed(egui::Key::ArrowRight) {
                    self.step_photo(1, true);
                }
                if i.key_pressed(egui::Key::ArrowLeft) {
                    self.step_photo(-1, true);
                }
                if i.key_pressed(egui::Key::N) {
                    open_new_window = true;
                }
            } else if !self.fit_to_window {
                // When zoomed in or out: arrow keys pan image smoothly (Shift = fine adjustment)
                let step = if i.modifiers.shift { 20.0 } else { 96.0 };
                let mut moved = false;
                if i.key_pressed(egui::Key::ArrowLeft) {
                    self.pan.x += step;
                    moved = true;
                }
                if i.key_pressed(egui::Key::ArrowRight) {
                    self.pan.x -= step;
                    moved = true;
                }
                if i.key_pressed(egui::Key::ArrowUp) {
                    self.pan.y += step;
                    moved = true;
                }
                if i.key_pressed(egui::Key::ArrowDown) {
                    self.pan.y -= step;
                    moved = true;
                }
                if moved {
                    self.clamp_pan();
                }
            } else {
                // At original Fit: Left / Right switches previous / next photo
                if i.key_pressed(egui::Key::ArrowRight) {
                    self.step_photo(1, false);
                }
                if i.key_pressed(egui::Key::ArrowLeft) {
                    self.step_photo(-1, false);
                }
            }

            // Fit & 100% zoom shortcuts
            if !i.modifiers.ctrl && (i.key_pressed(egui::Key::Num0) || i.key_pressed(egui::Key::F)) {
                self.fit_to_window = true;
                self.pan = egui::Vec2::ZERO;
            }
            if i.modifiers.shift && i.key_pressed(egui::Key::Num1) {
                self.fit_to_window = false;
                self.zoom = 1.0;
                self.pan = egui::Vec2::ZERO;
            }

            // Lock zoom vs Auto-Fit toggle
            if i.key_pressed(egui::Key::L) {
                self.zoom_lock_mode = match self.zoom_lock_mode {
                    ZoomLockMode::LockZoom => ZoomLockMode::AutoFit,
                    ZoomLockMode::AutoFit => ZoomLockMode::LockZoom,
                };
                session_dirty = true;
                self.toast(if self.zoom_lock_mode == ZoomLockMode::LockZoom {
                    "Zoom Locked across photos"
                } else {
                    "Auto-Fit on photo switch"
                });
            }

            // Rotate & Flip
            if i.key_pressed(egui::Key::R) {
                let ccw = i.modifiers.shift;
                self.rotate_current(!ccw);
            }
            if i.key_pressed(egui::Key::H) {
                self.flip_current(true);
            }
            if i.key_pressed(egui::Key::V) {
                self.flip_current(false);
            }

            // Star ratings 1-5 (when Shift/Ctrl not held)
            if !i.modifiers.shift && !i.modifiers.ctrl && !i.modifiers.command {
                let star_keys = [
                    (egui::Key::Num1, 1),
                    (egui::Key::Num2, 2),
                    (egui::Key::Num3, 3),
                    (egui::Key::Num4, 4),
                    (egui::Key::Num5, 5),
                ];
                for (key, star) in star_keys {
                    if i.key_pressed(key) {
                        self.set_current_rating(star);
                    }
                }
            }

            if i.key_pressed(egui::Key::I) {
                self.show_inspector = !self.show_inspector;
                session_dirty = true;
            }
            if i.key_pressed(egui::Key::B) {
                self.show_filmstrip = !self.show_filmstrip;
                if self.show_filmstrip {
                    self.scroll_filmstrip_frames = 2;
                }
                session_dirty = true;
            }
            if i.key_pressed(egui::Key::Space) {
                self.slideshow_active = !self.slideshow_active;
                self.last_slide_tick = Instant::now();
                self.toast(if self.slideshow_active {
                    format!("Slideshow started ({}s)", self.slideshow_interval_secs)
                } else {
                    "Slideshow paused".to_string()
                });
            }
            if i.key_pressed(egui::Key::E) && self.current_path().is_some() {
                self.show_export_modal = true;
            }
            let question_typed = i
                .events
                .iter()
                .any(|e| matches!(e, egui::Event::Text(t) if t == "?"));
            if question_typed || (i.modifiers.shift && i.key_pressed(egui::Key::Slash)) {
                self.show_shortcuts_modal = !self.show_shortcuts_modal;
            }
        });

        if session_dirty {
            self.persist_session();
        }
        if open_new_window {
            self.spawn_new_window();
        }
        if toggle_fullscreen {
            self.is_fullscreen = !self.is_fullscreen;
            ctx.send_viewport_cmd(egui::ViewportCommand::Fullscreen(self.is_fullscreen));
        }
    }

    fn sync_active_texture(&mut self, ctx: &egui::Context) {
        let protect = self.current_path().cloned();
        self.prefetch.poll(protect.as_deref());
        self.thumbnails.poll(ctx);

        let Some(path) = protect else {
            return;
        };
        if self.active_tex_path.as_ref() == Some(&path) {
            return;
        }
        if let Some(frame) = self.prefetch.cache.get(&path) {
            let tf = self.transforms.get(&path).copied().unwrap_or_default();
            let color_img = if tf.is_identity() {
                frame.color_image.clone()
            } else {
                let baked = apply_transforms(&frame.dynamic_image, tf).to_rgba8();
                egui::ColorImage::from_rgba_unmultiplied(
                    [baked.width() as usize, baked.height() as usize],
                    baked.as_raw(),
                )
            };
            self.active_texture = Some(ctx.load_texture(
                path.to_string_lossy(),
                color_img,
                egui::TextureOptions::LINEAR,
            ));
            self.active_tex_path = Some(path);
        }
    }

    fn draw_histogram(&self, ui: &mut egui::Ui, hist: &HistogramData) {
        let (rect, _) = ui.allocate_exact_size(
            egui::vec2(ui.available_width(), 98.0),
            egui::Sense::hover(),
        );
        let painter = ui.painter();
        painter.rect_filled(rect, 4.0, BG_CANVAS);
        painter.rect_stroke(rect, 4.0, egui::Stroke::new(1.0_f32, BORDER));

        // Subtle zone gridlines
        for frac in [0.25, 0.5, 0.75] {
            let gx = rect.left() + rect.width() * frac;
            painter.line_segment(
                [egui::pos2(gx, rect.top()), egui::pos2(gx, rect.bottom())],
                egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(0x1E, 0x1E, 0x1E)),
            );
        }

        let max_b = hist.max_bin.max(1) as f32;
        let draw_channel = |bins: &[u32; 256], color: egui::Color32| {
            for x in 0..256 {
                let fx = rect.left() + (x as f32 / 255.0) * rect.width();
                let h = (bins[x] as f32 / max_b).min(1.0) * (rect.height() - 6.0);
                if h > 0.5 {
                    painter.line_segment(
                        [egui::pos2(fx, rect.bottom()), egui::pos2(fx, rect.bottom() - h)],
                        egui::Stroke::new(1.0_f32, color),
                    );
                }
            }
        };

        match self.histogram_channel {
            HistogramChannel::Rgb => {
                draw_channel(&hist.r, egui::Color32::from_rgba_unmultiplied(230, 82, 82, 115));
                draw_channel(&hist.g, egui::Color32::from_rgba_unmultiplied(88, 198, 126, 110));
                draw_channel(&hist.b, egui::Color32::from_rgba_unmultiplied(92, 154, 240, 120));
                draw_channel(&hist.luma, egui::Color32::from_rgba_unmultiplied(242, 242, 242, 80));
            }
            HistogramChannel::Luma => {
                draw_channel(&hist.luma, egui::Color32::from_rgba_unmultiplied(242, 242, 242, 190));
            }
            HistogramChannel::Red => {
                draw_channel(&hist.r, egui::Color32::from_rgba_unmultiplied(235, 92, 92, 200));
            }
            HistogramChannel::Green => {
                draw_channel(&hist.g, egui::Color32::from_rgba_unmultiplied(96, 206, 134, 200));
            }
            HistogramChannel::Blue => {
                draw_channel(&hist.b, egui::Color32::from_rgba_unmultiplied(100, 160, 244, 200));
            }
        }
    }

    fn render_top_toolbar(&mut self, ctx: &egui::Context, visible: &[usize]) {
        let cur_pos = visible.iter().position(|&i| i == self.current_idx);
        let cur_path = self.current_path().cloned();
        let cur_tf = cur_path
            .as_ref()
            .and_then(|p| self.transforms.get(p).copied())
            .unwrap_or_default();

        egui::TopBottomPanel::top("top_bar")
            .frame(
                egui::Frame::none()
                    .fill(BG_PANEL)
                    .inner_margin(egui::Margin::symmetric(12.0, 8.0))
                    .stroke(egui::Stroke::new(1.0_f32, BORDER)),
            )
            .show(ctx, |ui| {
                ui.horizontal_wrapped(|ui| {
                    ui.add(egui::Image::from_texture(egui::load::SizedTexture::new(
                        self.logo_texture.id(),
                        egui::vec2(20.0_f32, 20.0_f32),
                    )));
                    ui.strong(egui::RichText::new("LumaRAW").size(15.0).color(TEXT_PRIMARY));
                    ui.separator();

                    if ui
                        .add(
                            egui::Button::new(
                                egui::RichText::new("Open Folder")
                                    .color(BG_CANVAS)
                                    .strong(),
                            )
                            .fill(ACCENT),
                        )
                        .clicked()
                    {
                        if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                            self.load_path(&dir);
                        }
                    }

                    if ui.button("Add Files").clicked() {
                        if let Some(picked) = rfd::FileDialog::new().pick_files() {
                            self.add_files(picked);
                        }
                    }

                    if let (Some(path), Some(pos)) = (&cur_path, cur_pos) {
                        ui.separator();
                        let fname = path
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("Untitled");
                        ui.label(egui::RichText::new(fname).color(TEXT_PRIMARY));
                        ui.label(
                            egui::RichText::new(format!(
                                "·  {:02} / {:02}",
                                pos + 1,
                                visible.len()
                            ))
                            .monospace()
                            .color(TEXT_MUTED),
                        );
                    }

                    ui.separator();

                    // Transforms
                    if ui.button("↺ CCW").on_hover_text("Rotate 90° CCW (Shift+R)").clicked() {
                        self.rotate_current(false);
                    }
                    if ui.button("↻ CW").on_hover_text("Rotate 90° CW (R)").clicked() {
                        self.rotate_current(true);
                    }
                    if ui.selectable_label(cur_tf.flip_h, "Flip H").on_hover_text("Flip Horizontal (H)").clicked() {
                        self.flip_current(true);
                    }
                    if ui.selectable_label(cur_tf.flip_v, "Flip V").on_hover_text("Flip Vertical (V)").clicked() {
                        self.flip_current(false);
                    }
                    if !cur_tf.is_identity() && ui.button("Reset").clicked() {
                        self.reset_current_transform();
                    }

                    ui.separator();

                    // Zoom Controls
                    if ui.button("−").on_hover_text("Zoom Out (Ctrl + -)").clicked() {
                        self.fit_to_window = false;
                        self.zoom = (self.zoom / 1.25).clamp(0.1, 16.0);
                        self.clamp_pan();
                    }
                    if ui
                        .button(
                            egui::RichText::new(format!("{:.0}%", self.zoom * 100.0)).monospace(),
                        )
                        .on_hover_text("Toggle Fit / 100% (0 / Shift+1)")
                        .clicked()
                    {
                        if self.fit_to_window {
                            self.fit_to_window = false;
                            self.zoom = 1.0;
                            self.pan = egui::Vec2::ZERO;
                        } else {
                            self.fit_to_window = true;
                            self.pan = egui::Vec2::ZERO;
                        }
                    }
                    if ui.button("+").on_hover_text("Zoom In (Ctrl + +)").clicked() {
                        self.fit_to_window = false;
                        self.zoom = (self.zoom * 1.25).clamp(0.1, 16.0);
                        self.clamp_pan();
                    }
                    if ui.selectable_label(self.fit_to_window, "Fit").clicked() {
                        self.fit_to_window = true;
                        self.pan = egui::Vec2::ZERO;
                    }
                    let lock_active = self.zoom_lock_mode == ZoomLockMode::LockZoom;
                    if ui
                        .selectable_label(
                            lock_active,
                            if lock_active { "Lock Zoom" } else { "Auto-Fit" },
                        )
                        .on_hover_text("Toggle zoom mode on switch (L)")
                        .clicked()
                    {
                        self.zoom_lock_mode = if lock_active {
                            ZoomLockMode::AutoFit
                        } else {
                            ZoomLockMode::LockZoom
                        };
                        self.persist_session();
                    }

                    ui.separator();

                    // Slideshow + interval
                    if ui
                        .selectable_label(
                            self.slideshow_active,
                            if self.slideshow_active { "Pause" } else { "Slideshow" },
                        )
                        .on_hover_text("Toggle Slideshow (Space)")
                        .clicked()
                    {
                        self.slideshow_active = !self.slideshow_active;
                        self.last_slide_tick = Instant::now();
                    }
                    egui::ComboBox::from_id_salt("slide_interval")
                        .width(46.0)
                        .selected_text(format!("{}s", self.slideshow_interval_secs))
                        .show_ui(ui, |ui| {
                            for secs in [2u64, 3, 5, 8] {
                                if ui
                                    .selectable_value(
                                        &mut self.slideshow_interval_secs,
                                        secs,
                                        format!("{secs}s"),
                                    )
                                    .changed()
                                {
                                    self.persist_session();
                                }
                            }
                        });

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("F11").on_hover_text("Fullscreen Darkroom (F11)").clicked() {
                            self.is_fullscreen = true;
                            ctx.send_viewport_cmd(egui::ViewportCommand::Fullscreen(true));
                        }
                        if ui.button("?").on_hover_text("Keyboard Shortcuts (?)").clicked() {
                            self.show_shortcuts_modal = !self.show_shortcuts_modal;
                        }
                        if ui
                            .add_enabled(cur_path.is_some(), egui::Button::new("Export"))
                            .on_hover_text("Export Transformed Image (E)")
                            .clicked()
                        {
                            self.show_export_modal = true;
                        }
                        if ui
                            .selectable_label(self.show_inspector, "Inspector")
                            .on_hover_text("Toggle EXIF & Histogram (I)")
                            .clicked()
                        {
                            self.show_inspector = !self.show_inspector;
                            self.persist_session();
                        }
                        if ui
                            .selectable_label(self.show_filmstrip, "Filmstrip")
                            .on_hover_text("Toggle Filmstrip (B)")
                            .clicked()
                        {
                            self.show_filmstrip = !self.show_filmstrip;
                            if self.show_filmstrip {
                                self.scroll_filmstrip_frames = 2;
                            }
                            self.persist_session();
                        }
                    });
                });
            });
    }

    fn render_inspector_panel(&mut self, ctx: &egui::Context) {
        let cur_path = self.current_path().cloned();

        egui::SidePanel::right("inspector")
            .exact_width(292.0)
            .frame(
                egui::Frame::none()
                    .fill(BG_PANEL)
                    .inner_margin(egui::Margin::same(14.0))
                    .stroke(egui::Stroke::new(1.0_f32, BORDER)),
            )
            .show(ctx, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    let Some(path) = cur_path else {
                        ui.label(egui::RichText::new("No active image selected.").color(TEXT_MUTED));
                        return;
                    };

                    // Histogram Header + Channel Switcher
                    ui.horizontal(|ui| {
                        ui.strong("Histogram");
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            for (mode, label) in [
                                (HistogramChannel::Blue, "B"),
                                (HistogramChannel::Green, "G"),
                                (HistogramChannel::Red, "R"),
                                (HistogramChannel::Luma, "Y"),
                                (HistogramChannel::Rgb, "RGB"),
                            ] {
                                ui.selectable_value(&mut self.histogram_channel, mode, label);
                            }
                        });
                    });
                    ui.add_space(6.0);

                    if let Some(frame) = self.prefetch.cache.get(&path) {
                        self.draw_histogram(ui, &frame.histogram);
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            ui.label(
                                egui::RichText::new(format!(
                                    "Blacks {:.1}%",
                                    frame.histogram.shadow_clip_pct
                                ))
                                .monospace()
                                .size(11.0)
                                .color(TEXT_MUTED),
                            );
                            ui.label(
                                egui::RichText::new(format!("· Mean {}", frame.histogram.mean_luma))
                                    .monospace()
                                    .size(11.0)
                                    .color(TEXT_MUTED),
                            );
                            ui.label(
                                egui::RichText::new(format!(
                                    "· Whites {:.1}%",
                                    frame.histogram.highlight_clip_pct
                                ))
                                .monospace()
                                .size(11.0)
                                .color(TEXT_MUTED),
                            );
                        });
                    } else {
                        ui.label(egui::RichText::new("Computing histogram…").color(TEXT_MUTED));
                    }

                    ui.add_space(10.0);
                    ui.separator();
                    ui.add_space(8.0);

                    // Interactive 5-Star Rating Control
                    let cur_rating = self.ratings.get(&path).copied().unwrap_or(0);
                    ui.horizontal(|ui| {
                        ui.strong("Rating");
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(egui::RichText::new("Keys 1–5").monospace().size(11.0).color(TEXT_MUTED));
                        });
                    });
                    ui.add_space(4.0);
                    ui.horizontal(|ui| {
                        for star in 1u8..=5 {
                            let active = cur_rating >= star;
                            let txt = egui::RichText::new("★")
                                .size(18.0)
                                .color(if active { ACCENT } else { egui::Color32::from_rgb(0x48, 0x48, 0x48) });
                            if ui.add(egui::Button::new(txt).frame(false)).clicked() {
                                self.set_current_rating(star);
                            }
                        }
                        if cur_rating > 0 && ui.small_button("Clear").clicked() {
                            self.ratings.insert(path.clone(), 0);
                            self.persist_session();
                        }
                    });

                    ui.add_space(10.0);
                    ui.separator();
                    ui.add_space(8.0);

                    // EXIF & File Details
                    ui.strong("EXIF & File Details");
                    ui.add_space(6.0);
                    if let Some(frame) = self.prefetch.cache.get(&path) {
                        let exif = &frame.exif;
                        let exposure = format!(
                            "{}  ·  {}  ·  ISO {}  ·  {}",
                            exif.shutter_speed.as_deref().unwrap_or("—"),
                            exif.aperture.as_deref().unwrap_or("—"),
                            exif.iso.as_deref().unwrap_or("—"),
                            exif.focal_length.as_deref().unwrap_or("—"),
                        );
                        egui::Frame::none()
                            .fill(BG_CANVAS)
                            .stroke(egui::Stroke::new(1.0_f32, BORDER))
                            .rounding(4.0)
                            .inner_margin(egui::Margin::symmetric(8.0, 6.0))
                            .show(ui, |ui| {
                                ui.label(egui::RichText::new(exposure).monospace().size(11.5));
                            });
                        ui.add_space(8.0);

                        let ext = path
                            .extension()
                            .and_then(|e| e.to_str())
                            .unwrap_or("")
                            .to_ascii_uppercase();
                        let camera = match (&exif.camera_make, &exif.camera_model) {
                            (Some(mk), Some(md)) => format!("{mk} {md}"),
                            (None, Some(md)) => md.clone(),
                            (Some(mk), None) => mk.clone(),
                            _ => "—".to_string(),
                        };

                        egui::Grid::new("exif_grid")
                            .num_columns(2)
                            .spacing([10.0, 6.0])
                            .show(ui, |ui| {
                                let rows: Vec<(&str, String)> = vec![
                                    ("Camera", camera),
                                    ("Lens", exif.lens_model.clone().unwrap_or_else(|| "—".into())),
                                    ("Captured", exif.date_taken.clone().unwrap_or_else(|| "—".into())),
                                    (
                                        "Dimensions",
                                        format!(
                                            "{} × {} px",
                                            frame.dynamic_image.width(),
                                            frame.dynamic_image.height()
                                        ),
                                    ),
                                    ("File Size", format_bytes(exif.file_size_bytes)),
                                    ("Format", format!("{ext} ({})", frame.decode_mode.label())),
                                    (
                                        "Color Space",
                                        exif.color_space.clone().unwrap_or_else(|| {
                                            if frame.is_raw { "Camera RAW".into() } else { "sRGB".into() }
                                        }),
                                    ),
                                ];
                                for (k, v) in rows {
                                    ui.label(egui::RichText::new(k).size(12.0).color(TEXT_MUTED));
                                    ui.label(egui::RichText::new(v).monospace().size(11.5));
                                    ui.end_row();
                                }
                            });
                    }

                    ui.add_space(12.0);
                    ui.separator();
                    ui.add_space(8.0);

                    let tf = self.transforms.get(&path).copied().unwrap_or_default();
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new("Transform").color(TEXT_MUTED));
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            ui.label(
                                egui::RichText::new(format!(
                                    "{}°{}{}",
                                    tf.rotation,
                                    if tf.flip_h { " · Flip H" } else { "" },
                                    if tf.flip_v { " · Flip V" } else { "" },
                                ))
                                .monospace()
                                .size(11.5),
                            );
                        });
                    });
                    ui.add_space(8.0);
                    if ui
                        .add_sized(
                            [ui.available_width(), 30.0],
                            egui::Button::new("Export Transformed Image (E)"),
                        )
                        .clicked()
                    {
                        self.show_export_modal = true;
                    }
                });
            });
    }

    fn render_filmstrip_panel(&mut self, ctx: &egui::Context, visible: &[usize]) {
        egui::TopBottomPanel::bottom("filmstrip")
            .exact_height(132.0)
            .frame(
                egui::Frame::none()
                    .fill(BG_PANEL)
                    .inner_margin(egui::Margin::symmetric(12.0, 6.0))
                    .stroke(egui::Stroke::new(1.0_f32, BORDER)),
            )
            .show(ctx, |ui| {
                // Filter Strip
                ui.horizontal(|ui| {
                    for (flt, label) in [
                        (FormatFilter::All, "All"),
                        (FormatFilter::RawOnly, "RAW Only"),
                        (FormatFilter::StandardOnly, "Raster"),
                    ] {
                        if ui.selectable_label(self.format_filter == flt, label).clicked() {
                            self.format_filter = flt;
                        }
                    }

                    ui.separator();
                    ui.label(egui::RichText::new("Filter:").size(11.5).color(TEXT_MUTED));
                    if ui.selectable_label(self.min_rating_filter == 0, "Any").clicked() {
                        self.min_rating_filter = 0;
                    }
                    for s in 1u8..=5 {
                        let label = if s < 5 { format!("{s}★+") } else { "5★".into() };
                        if ui.selectable_label(self.min_rating_filter == s, label).clicked() {
                            self.min_rating_filter = if self.min_rating_filter == s { 0 } else { s };
                        }
                    }

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.label(
                            egui::RichText::new(format!(
                                "{} of {} frames",
                                visible.len(),
                                self.files.len()
                            ))
                            .monospace()
                            .size(11.5)
                            .color(TEXT_MUTED),
                        );
                    });
                });

                ui.add_space(4.0);

                // Horizontal Thumbnail Strip (auto-slides to keep selected frame centered)
                let mut clicked_idx: Option<usize> = None;
                let should_scroll_active = self.scroll_filmstrip_frames > 0;
                let mut scrolled_active = false;
                egui::ScrollArea::horizontal()
                    .id_salt("filmstrip_scroll")
                    .auto_shrink([false, false])
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            if visible.is_empty() {
                                ui.label(
                                    egui::RichText::new("No frames match the active filter.")
                                        .color(TEXT_MUTED),
                                );
                                return;
                            }

                            for &idx in visible {
                                let path = self.files[idx].clone();
                                let is_active = idx == self.current_idx;
                                let rating = self.ratings.get(&path).copied().unwrap_or(0);
                                let ext = path
                                    .extension()
                                    .and_then(|e| e.to_str())
                                    .unwrap_or("")
                                    .to_ascii_uppercase();

                                let (rect, resp) = ui.allocate_exact_size(
                                    egui::vec2(108.0, 78.0),
                                    egui::Sense::click(),
                                );
                                if resp.clicked() {
                                    clicked_idx = Some(idx);
                                }
                                if is_active && should_scroll_active {
                                    resp.scroll_to_me(Some(egui::Align::Center));
                                    scrolled_active = true;
                                }

                                // Prioritize decoding thumbnails currently visible or near the viewport
                                if is_active || ui.is_rect_visible(rect.expand(360.0)) {
                                    self.thumbnails.request(&path);
                                }

                                let painter = ui.painter();
                                painter.rect_filled(rect, 4.0, BG_CANVAS);

                                if let Some(tex) = self.thumbnails.textures.get(&path) {
                                    painter.image(
                                        tex.id(),
                                        rect.shrink(1.0),
                                        egui::Rect::from_min_max(
                                            egui::pos2(0.0, 0.0),
                                            egui::pos2(1.0, 1.0),
                                        ),
                                        egui::Color32::WHITE,
                                    );
                                } else {
                                    painter.text(
                                        rect.center(),
                                        egui::Align2::CENTER_CENTER,
                                        "…",
                                        egui::FontId::monospace(14.0),
                                        TEXT_MUTED,
                                    );
                                }

                                // Bottom scrim with extension & rating
                                let scrim = egui::Rect::from_min_max(
                                    egui::pos2(rect.left() + 1.0, rect.bottom() - 18.0),
                                    egui::pos2(rect.right() - 1.0, rect.bottom() - 1.0),
                                );
                                painter.rect_filled(
                                    scrim,
                                    0.0,
                                    egui::Color32::from_rgba_unmultiplied(0, 0, 0, 185),
                                );
                                painter.text(
                                    egui::pos2(scrim.left() + 5.0, scrim.center().y),
                                    egui::Align2::LEFT_CENTER,
                                    &ext,
                                    egui::FontId::monospace(10.0),
                                    if is_raw_path(&path) { ACCENT } else { TEXT_PRIMARY },
                                );
                                if rating > 0 {
                                    painter.text(
                                        egui::pos2(scrim.right() - 5.0, scrim.center().y),
                                        egui::Align2::RIGHT_CENTER,
                                        format!("{rating}★"),
                                        egui::FontId::monospace(10.0),
                                        ACCENT,
                                    );
                                }

                                let stroke = if is_active {
                                    egui::Stroke::new(2.0_f32, ACCENT)
                                } else if resp.hovered() {
                                    egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(0x48, 0x48, 0x48))
                                } else {
                                    egui::Stroke::new(1.0_f32, BORDER)
                                };
                                painter.rect_stroke(rect, 4.0, stroke);
                            }
                        });
                    });

                if scrolled_active {
                    self.scroll_filmstrip_frames = self.scroll_filmstrip_frames.saturating_sub(1);
                    if self.scroll_filmstrip_frames > 0 {
                        ctx.request_repaint();
                    }
                }

                if let Some(idx) = clicked_idx {
                    self.select_index(idx, false);
                }
            });
    }

    fn render_modals(&mut self, ctx: &egui::Context) {
        if self.show_export_modal {
            let mut open = self.show_export_modal;
            let cur_path = self.current_path().cloned();
            let mut trigger_export = false;
            let mut cancel_clicked = false;

            egui::Window::new("Export Image to Disk")
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::CENTER_CENTER, egui::vec2(0.0, 0.0))
                .show(ctx, |ui| {
                    let Some(path) = &cur_path else {
                        ui.label("No active photo.");
                        return;
                    };
                    let tf = self.transforms.get(path).copied().unwrap_or_default();
                    let img_dims = self
                        .prefetch
                        .cache
                        .get(path)
                        .map(|f| (f.dynamic_image.width(), f.dynamic_image.height()));

                    if let Some((src_w, src_h)) = img_dims {
                        let (out_w, out_h) = output_dimensions(src_w, src_h, tf);
                        ui.label(format!(
                            "Source: {}",
                            path.file_name().and_then(|s| s.to_str()).unwrap_or("photo")
                        ));
                        ui.label(
                            egui::RichText::new(format!("Output Dimensions: {out_w} × {out_h} px"))
                                .monospace(),
                        );
                        ui.label(
                            egui::RichText::new(format!(
                                "Baked Transforms: {}°{}{}",
                                tf.rotation,
                                if tf.flip_h { " · Flip H" } else { "" },
                                if tf.flip_v { " · Flip V" } else { "" },
                            ))
                            .color(ACCENT),
                        );
                        ui.add_space(8.0);

                        ui.horizontal(|ui| {
                            ui.label("Format:");
                            for fmt in [
                                ExportFormat::Png,
                                ExportFormat::Jpeg,
                                ExportFormat::WebP,
                                ExportFormat::Tiff,
                            ] {
                                ui.selectable_value(&mut self.export_format, fmt, fmt.label());
                            }
                        });

                        if self.export_format == ExportFormat::Jpeg {
                            ui.add(
                                egui::Slider::new(&mut self.export_jpeg_quality, 60..=100)
                                    .text("JPEG Quality"),
                            );
                        }

                        ui.add_space(10.0);
                        ui.horizontal(|ui| {
                            if ui
                                .add(
                                    egui::Button::new(
                                        egui::RichText::new("Save to Disk")
                                            .color(BG_CANVAS)
                                            .strong(),
                                    )
                                    .fill(ACCENT),
                                )
                                .clicked()
                            {
                                trigger_export = true;
                            }
                            if ui.button("Cancel").clicked() {
                                cancel_clicked = true;
                            }
                        });
                    } else {
                        ui.label("Waiting for image decode to finish…");
                    }
                });

            if cancel_clicked {
                open = false;
            }

            if trigger_export {
                if let Some(path) = cur_path {
                    let tf = self.transforms.get(&path).copied().unwrap_or_default();
                    let stem = path
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("photo")
                        .to_string();
                    let export_res = self.prefetch.cache.get(&path).map(|frame| {
                        export_to_disk(
                            &frame.dynamic_image,
                            tf,
                            &stem,
                            self.export_format,
                            self.export_jpeg_quality,
                        )
                    });
                    if let Some(res) = export_res {
                        match res {
                            Ok(Some(info)) => {
                                self.toast(format!(
                                    "Exported {}×{} ({}) → {}",
                                    info.width,
                                    info.height,
                                    format_bytes(info.bytes),
                                    info.destination
                                ));
                                open = false;
                            }
                            Ok(None) => {}
                            Err(err) => self.toast(err),
                        }
                    }
                }
            }

            if !open {
                self.show_export_modal = false;
            }
        }

        if self.show_shortcuts_modal {
            let mut open = self.show_shortcuts_modal;
            egui::Window::new("Keyboard Shortcuts")
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::CENTER_CENTER, egui::vec2(0.0, 0.0))
                .show(ctx, |ui| {
                    egui::Grid::new("shortcuts_grid")
                        .num_columns(2)
                        .spacing([18.0, 6.0])
                        .show(ui, |ui| {
                            let rows = [
                                ("Left / Right", "Previous / Next photo at Fit; pan left / right when zoomed"),
                                ("Up / Down", "Pan up / down when zoomed in or out"),
                                ("Shift + Arrows", "Fine precision panning when zoomed"),
                                ("Ctrl + Left / Right", "Switch photo & reset to original Fit"),
                                ("Ctrl + + / -", "Zoom in / Zoom out"),
                                ("Mouse Wheel", "Zoom directly toward cursor"),
                                ("Double-Click", "Toggle Fit and 100% view"),
                                ("ESC", "Reset zoomed image to Fit (press again to exit F11)"),
                                ("0 or F / Shift+1", "Fit to window / 100% actual pixels"),
                                ("L", "Toggle Lock Zoom vs. Auto-Fit"),
                                ("F11", "Toggle distraction-free Fullscreen"),
                                ("R / Shift+R", "Rotate 90° clockwise / counter-clockwise"),
                                ("H / V", "Flip horizontal / Flip vertical"),
                                ("1 – 5", "Assign 1–5 star rating (repeat to clear)"),
                                ("Space", "Start / Pause slideshow"),
                                ("I / B / E", "Toggle Inspector / Toggle Filmstrip / Export"),
                                ("?", "Open / Close Keyboard Shortcuts page"),
                                ("Ctrl + N", "Open a separate LumaRAW window (--new-window)"),
                            ];
                            for (k, v) in rows {
                                ui.label(egui::RichText::new(k).monospace().color(ACCENT));
                                ui.label(v);
                                ui.end_row();
                            }
                        });
                });
            if !open {
                self.show_shortcuts_modal = false;
            }
        }
    }
}

impl eframe::App for LumaRawApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // Single-instance reuse & focus: handle photos double-clicked in File Explorer
        let mut incoming_events: Vec<Option<PathBuf>> = Vec::new();
        if let Some(rx) = &self.incoming_rx {
            while let Ok(evt) = rx.try_recv() {
                incoming_events.push(evt);
            }
        }
        if !incoming_events.is_empty() {
            for evt in incoming_events {
                if let Some(path) = evt {
                    self.open_from_external(&path);
                }
            }
            self.focus_pulse_frames = 2;
        }

        // Briefly pulse AlwaysOnTop -> Normal so Windows reliably brings the reused window to front
        if self.focus_pulse_frames > 0 {
            if self.focus_pulse_frames == 2 {
                ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
                ctx.send_viewport_cmd(egui::ViewportCommand::WindowLevel(
                    egui::WindowLevel::AlwaysOnTop,
                ));
                ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
                ctx.request_repaint();
            } else {
                ctx.send_viewport_cmd(egui::ViewportCommand::WindowLevel(
                    egui::WindowLevel::Normal,
                ));
                ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
            }
            self.focus_pulse_frames -= 1;
        }

        // Handle local drag-and-drop folders or files
        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        if let Some(first) = dropped.first() {
            if let Some(path) = &first.path {
                self.load_path(path);
            }
        }
        let is_hovering_files = ctx.input(|i| !i.raw.hovered_files.is_empty());

        self.handle_shortcuts(ctx);
        self.sync_active_texture(ctx);

        // Keep current_idx aligned with active filter
        let visible = self.filtered_indices();
        if !visible.is_empty() && !visible.contains(&self.current_idx) {
            self.select_index(visible[0], false);
        }

        // Slideshow timer
        if self.slideshow_active && visible.len() >= 2 {
            ctx.request_repaint_after(Duration::from_millis(200));
            if self.last_slide_tick.elapsed() >= Duration::from_secs(self.slideshow_interval_secs) {
                self.step_photo(1, false);
                self.last_slide_tick = Instant::now();
            }
        }

        // Top Bar, Bottom Filmstrip & Right Inspector (hidden cleanly in F11 fullscreen)
        if !self.is_fullscreen {
            self.render_top_toolbar(ctx, &visible);
            if self.show_filmstrip {
                self.render_filmstrip_panel(ctx, &visible);
            }
            if self.show_inspector {
                self.render_inspector_panel(ctx);
            }
        }

        // Central Darkroom Canvas
        egui::CentralPanel::default()
            .frame(egui::Frame::none().fill(BG_CANVAS))
            .show(ctx, |ui| {
                let rect = ui.available_rect_before_wrap();
                self.last_viewport_size = rect.size();
                let response = ui.allocate_rect(rect, egui::Sense::click_and_drag());

                // Double-click toggles Fit <-> 100%
                if response.double_clicked() && self.active_texture.is_some() {
                    if self.fit_to_window || (self.zoom - 1.0).abs() > 0.05 {
                        self.fit_to_window = false;
                        self.zoom = 1.0;
                        self.pan = egui::Vec2::ZERO;
                    } else {
                        self.fit_to_window = true;
                        self.pan = egui::Vec2::ZERO;
                    }
                }

                // Mouse drag pan (clamped to bounds)
                if response.dragged() {
                    self.pan += response.drag_delta();
                    self.clamp_pan();
                }

                // True zoom-to-cursor scroll wheel
                let (scroll_y, hover_pos) =
                    ctx.input(|i| (i.raw_scroll_delta.y, i.pointer.hover_pos()));
                if response.hovered() && scroll_y.abs() > 0.1 && self.active_texture.is_some() {
                    let prev_zoom = self.zoom.max(0.01);
                    let factor = if scroll_y > 0.0 { 1.14 } else { 1.0 / 1.14 };
                    let next_zoom = (prev_zoom * factor).clamp(0.1, 16.0);
                    let ratio = next_zoom / prev_zoom;

                    if let Some(pos) = hover_pos {
                        let cursor_offset = pos - rect.center();
                        self.pan = cursor_offset - (cursor_offset - self.pan) * ratio;
                    }
                    self.fit_to_window = false;
                    self.zoom = next_zoom;
                    self.clamp_pan();
                }

                if let Some(path) = self.current_path().cloned() {
                    if let Some(err) = self.prefetch.errors.get(&path) {
                        ui.centered_and_justified(|ui| {
                            ui.vertical_centered(|ui| {
                                ui.colored_label(egui::Color32::from_rgb(0xEA, 0x43, 0x35), "Unable to decode file");
                                ui.label(egui::RichText::new(err).color(TEXT_MUTED));
                            });
                        });
                    } else if let Some(tex) = &self.active_texture {
                        let img_size = tex.size_vec2();
                        if self.fit_to_window {
                            let pad = if self.is_fullscreen { 24.0 } else { 44.0 };
                            let sx = (rect.width() - pad).max(64.0) / img_size.x.max(1.0);
                            let sy = (rect.height() - pad).max(64.0) / img_size.y.max(1.0);
                            self.zoom = sx.min(sy).clamp(0.05, 1.0);
                        }
                        let draw_size = img_size * self.zoom;
                        let center = rect.center() + self.pan;
                        let img_rect = egui::Rect::from_center_size(center, draw_size);
                        ui.painter().image(
                            tex.id(),
                            img_rect,
                            egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
                            egui::Color32::WHITE,
                        );
                    } else if self.prefetch.is_loading(&path) {
                        ui.centered_and_justified(|ui| {
                            ui.label(
                                egui::RichText::new("Decoding local file offline…").color(TEXT_MUTED),
                            );
                        });
                    }
                } else {
                    ui.centered_and_justified(|ui| {
                        ui.vertical_centered(|ui| {
                            ui.add(egui::Image::from_texture(egui::load::SizedTexture::new(
                                self.logo_texture.id(),
                                egui::vec2(56.0_f32, 56.0_f32),
                            )));
                            ui.add_space(10.0);
                            ui.heading("Open a local folder or drop RAW / image files here");
                            ui.add_space(6.0);
                            ui.label(
                                egui::RichText::new(
                                    "100% offline · Supports DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2, JPG, PNG, WebP, TIFF",
                                )
                                .color(TEXT_MUTED),
                            );
                        });
                    });
                }

                // Bottom-left zoomed HUD hint
                if !self.fit_to_window && self.active_texture.is_some() {
                    let hud_pos = egui::pos2(rect.left() + 14.0, rect.bottom() - 34.0);
                    egui::Area::new(egui::Id::new("zoom_hud"))
                        .fixed_pos(hud_pos)
                        .interactable(false)
                        .show(ctx, |ui| {
                            egui::Frame::none()
                                .fill(egui::Color32::from_rgba_unmultiplied(20, 20, 20, 225))
                                .stroke(egui::Stroke::new(1.0_f32, BORDER))
                                .rounding(4.0)
                                .inner_margin(egui::Margin::symmetric(10.0, 4.0))
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.label(
                                            egui::RichText::new(format!("{:.0}%", self.zoom * 100.0))
                                                .monospace()
                                                .size(11.5)
                                                .color(ACCENT),
                                        );
                                        ui.label(
                                            egui::RichText::new(
                                                "· Arrows pan (Shift fine) · Ctrl+←/→ switch · Esc fit",
                                            )
                                            .monospace()
                                            .size(11.5)
                                            .color(TEXT_MUTED),
                                        );
                                    });
                                });
                        });
                }

                // Fullscreen top-edge hover HUD
                if self.is_fullscreen {
                    let show_fs_hud = hover_pos
                        .map(|p| p.y < rect.top() + 70.0)
                        .unwrap_or(false);
                    if show_fs_hud {
                        egui::Area::new(egui::Id::new("fs_top_hud"))
                            .fixed_pos(egui::pos2(rect.left() + 14.0, rect.top() + 12.0))
                            .show(ctx, |ui| {
                                egui::Frame::none()
                                    .fill(egui::Color32::from_rgba_unmultiplied(20, 20, 20, 230))
                                    .stroke(egui::Stroke::new(1.0_f32, BORDER))
                                    .rounding(4.0)
                                    .inner_margin(egui::Margin::symmetric(12.0, 6.0))
                                    .show(ui, |ui| {
                                        ui.horizontal(|ui| {
                                            if let Some(p) = self.current_path() {
                                                let name = p
                                                    .file_name()
                                                    .and_then(|s| s.to_str())
                                                    .unwrap_or("");
                                                ui.label(name);
                                            }
                                            ui.label(
                                                egui::RichText::new(format!(
                                                    "· {:.0}%",
                                                    self.zoom * 100.0
                                                ))
                                                .monospace()
                                                .color(ACCENT),
                                            );
                                            if ui.button("Exit Fullscreen (F11)").clicked() {
                                                self.is_fullscreen = false;
                                                ctx.send_viewport_cmd(
                                                    egui::ViewportCommand::Fullscreen(false),
                                                );
                                            }
                                        });
                                    });
                            });
                    }
                }

                // Drag-and-drop overlay indicator
                if is_hovering_files {
                    let painter = ui.painter();
                    painter.rect_filled(
                        rect,
                        0.0,
                        egui::Color32::from_rgba_unmultiplied(13, 13, 13, 210),
                    );
                    painter.rect_stroke(rect.shrink(16.0), 8.0, egui::Stroke::new(2.0_f32, ACCENT));
                    painter.text(
                        rect.center(),
                        egui::Align2::CENTER_CENTER,
                        "Drop local folder or RAW / image files to open offline",
                        egui::FontId::proportional(18.0),
                        TEXT_PRIMARY,
                    );
                }
            });

        // Floating Status Toast (auto-dismisses after 2.2s)
        if let Some((msg, at)) = self.status_toast.clone() {
            if at.elapsed() < Duration::from_millis(2200) {
                ctx.request_repaint_after(Duration::from_millis(120));
                egui::Area::new(egui::Id::new("status_toast"))
                    .anchor(egui::Align2::CENTER_BOTTOM, egui::vec2(0.0, -24.0))
                    .interactable(false)
                    .show(ctx, |ui| {
                        egui::Frame::none()
                            .fill(BG_ELEVATED)
                            .stroke(egui::Stroke::new(1.0_f32, BORDER))
                            .rounding(4.0)
                            .inner_margin(egui::Margin::symmetric(14.0, 6.0))
                            .show(ui, |ui| {
                                ui.label(egui::RichText::new(msg).size(12.0).color(TEXT_PRIMARY));
                            });
                    });
            } else {
                self.status_toast = None;
            }
        }

        self.render_modals(ctx);
    }
}
