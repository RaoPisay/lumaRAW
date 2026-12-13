use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::exporter::ImageTransform;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ZoomLockMode {
    LockZoom,
    AutoFit,
}

impl Default for ZoomLockMode {
    fn default() -> Self {
        Self::AutoFit
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SessionData {
    pub zoom_lock_mode: ZoomLockMode,
    pub show_inspector: bool,
    pub show_filmstrip: bool,
    pub slideshow_interval_secs: u64,
    pub transforms: HashMap<String, ImageTransform>,
    pub ratings: HashMap<String, u8>,
}

impl Default for SessionData {
    fn default() -> Self {
        Self {
            zoom_lock_mode: ZoomLockMode::AutoFit,
            show_inspector: true,
            show_filmstrip: true,
            slideshow_interval_secs: 3,
            transforms: HashMap::new(),
            ratings: HashMap::new(),
        }
    }
}

fn session_file_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA").map(PathBuf::from)?;

    #[cfg(not(target_os = "windows"))]
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;

    Some(base.join("LumaRAW").join("session.json"))
}

pub fn load_session() -> SessionData {
    let Some(path) = session_file_path() else {
        return SessionData::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return SessionData::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_session(data: &SessionData) {
    let Some(path) = session_file_path() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(data) {
        let _ = fs::write(path, json);
    }
}
