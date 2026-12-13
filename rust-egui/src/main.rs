#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod decoder;
mod exporter;
mod icon;
mod metadata;
mod single_instance;
mod storage;

use std::path::PathBuf;
use std::sync::Arc;
use eframe::egui;

use single_instance::{SingleInstanceHost, SingleInstanceStatus};

fn apply_darkroom_visuals(ctx: &egui::Context) {
    let mut visuals = egui::Visuals::dark();

    // True neutral-gray darkroom palette (0% chroma cast)
    visuals.window_fill = egui::Color32::from_rgb(0x14, 0x14, 0x14);
    visuals.panel_fill = egui::Color32::from_rgb(0x14, 0x14, 0x14);
    visuals.extreme_bg_color = egui::Color32::from_rgb(0x0D, 0x0D, 0x0D);
    visuals.faint_bg_color = egui::Color32::from_rgb(0x1C, 0x1C, 0x1C);
    visuals.override_text_color = Some(egui::Color32::from_rgb(0xF2, 0xF2, 0xF2));

    let accent = egui::Color32::from_rgb(0xE5, 0xA9, 0x3C);
    visuals.selection.bg_fill = accent.gamma_multiply(0.28);
    visuals.selection.stroke = egui::Stroke::new(1.0_f32, accent);

    visuals.widgets.noninteractive.bg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(0x26, 0x26, 0x26));
    visuals.widgets.inactive.weak_bg_fill = egui::Color32::from_rgb(0x1C, 0x1C, 0x1C);
    visuals.widgets.hovered.weak_bg_fill = egui::Color32::from_rgb(0x26, 0x26, 0x26);
    visuals.widgets.active.weak_bg_fill = egui::Color32::from_rgb(0x30, 0x30, 0x30);

    ctx.set_visuals(visuals);
}

fn resolve_abs_path(raw: String) -> PathBuf {
    let path = PathBuf::from(raw);
    if path.is_absolute() {
        path
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(&path))
            .unwrap_or(path)
    }
}

fn main() -> eframe::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let force_new_window = args.iter().any(|a| a == "--new-window");
    let initial_path = args
        .into_iter()
        .find(|a| !a.starts_with("--"))
        .map(resolve_abs_path);

    let instance_host = if force_new_window {
        None
    } else {
        match SingleInstanceHost::acquire_or_forward(initial_path.as_ref()) {
            SingleInstanceStatus::Primary(host) => Some(host),
            SingleInstanceStatus::ForwardedToExisting => return Ok(()),
            SingleInstanceStatus::Standalone => None,
        }
    };

    let native_options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("LumaRAW")
            .with_icon(Arc::new(icon::build_window_icon()))
            .with_inner_size([1440.0, 900.0])
            .with_min_inner_size([860.0, 560.0])
            .with_drag_and_drop(true),
        ..Default::default()
    };

    eframe::run_native(
        "LumaRAW",
        native_options,
        Box::new(move |cc| {
            apply_darkroom_visuals(&cc.egui_ctx);
            let (incoming_rx, instance_guard) = match instance_host {
                Some(h) => {
                    let (rx, guard) = h.start_listening(cc.egui_ctx.clone());
                    (Some(rx), Some(guard))
                }
                None => (None, None),
            };
            Ok(Box::new(app::LumaRawApp::new(
                cc.egui_ctx.clone(),
                initial_path,
                incoming_rx,
                instance_guard,
            )))
        }),
    )
}
