import cargoToml from '../../rust-egui/Cargo.toml?raw';
import buildRs from '../../rust-egui/build.rs?raw';
import readmeMd from '../../rust-egui/README.md?raw';
import buildInstallerPs1 from '../../rust-egui/build-installer.ps1?raw';
import buildWinPs1 from '../../rust-egui/build-windows.ps1?raw';
import buildWinBat from '../../rust-egui/build-windows.bat?raw';
import buildWinSh from '../../rust-egui/build-windows.sh?raw';
import installWinPs1 from '../../rust-egui/install-windows.ps1?raw';
import uninstallWinPs1 from '../../rust-egui/uninstall-windows.ps1?raw';
import installerIss from '../../rust-egui/installer.iss?raw';
import ghWorkflowYml from '../../rust-egui/.github/workflows/build-windows-installer.yml?raw';
import mainRs from '../../rust-egui/src/main.rs?raw';
import iconRs from '../../rust-egui/src/icon.rs?raw';
import appRs from '../../rust-egui/src/app.rs?raw';
import decoderRs from '../../rust-egui/src/decoder.rs?raw';
import metadataRs from '../../rust-egui/src/metadata.rs?raw';
import exporterRs from '../../rust-egui/src/exporter.rs?raw';
import singleInstanceRs from '../../rust-egui/src/single_instance.rs?raw';
import storageRs from '../../rust-egui/src/storage.rs?raw';
import type { RustProjectFile } from '../types/viewer';

export const RUST_EGUI_PROJECT_FILES: RustProjectFile[] = [
  {
    path: 'lumaraw/build-installer.ps1',
    language: 'powershell',
    summary: 'One-click builder producing standalone installable dist\\LumaRAW-Setup-x64.exe via Inno Setup 6 or built-in Windows IExpress.',
    content: buildInstallerPs1,
  },
  {
    path: 'lumaraw/.github/workflows/build-windows-installer.yml',
    language: 'yaml',
    summary: 'GitHub Actions workflow that builds and uploads LumaRAW-Setup-x64.exe on a native windows-latest runner (zero local tools needed).',
    content: ghWorkflowYml,
  },
  {
    path: 'lumaraw/build-windows.ps1',
    language: 'powershell',
    summary: 'Windows PowerShell script that compiles a standalone 64-bit dist\\lumaraw-win64.exe with embedded app icon.',
    content: buildWinPs1,
  },
  {
    path: 'lumaraw/install-windows.ps1',
    language: 'powershell',
    summary: 'Per-user Windows installer registering LumaRAW in Windows Default Apps for 24 RAW & raster image formats.',
    content: installWinPs1,
  },
  {
    path: 'lumaraw/uninstall-windows.ps1',
    language: 'powershell',
    summary: 'Clean Windows uninstaller removing binaries, shortcuts, and all HKCU file association registry keys.',
    content: uninstallWinPs1,
  },
  {
    path: 'lumaraw/installer.iss',
    language: 'inno',
    summary: 'Inno Setup 6 script that builds a redistributable 64-bit Windows Setup wizard (dist\\LumaRAW-Setup-x64.exe).',
    content: installerIss,
  },
  {
    path: 'lumaraw/build-windows.bat',
    language: 'batch',
    summary: 'Windows Command Prompt batch script for one-click 64-bit Windows .exe release builds.',
    content: buildWinBat,
  },
  {
    path: 'lumaraw/build-windows.sh',
    language: 'shell',
    summary: 'Linux/macOS MinGW-w64 cross-compilation script targeting x86_64-pc-windows-gnu to output dist/lumaraw-win64.exe.',
    content: buildWinSh,
  },
  {
    path: 'lumaraw/build.rs',
    language: 'rust',
    summary: 'Compile-time pure-Rust icon generator creating a multi-resolution Windows .ico (16–256px) and embedding it via winres.',
    content: buildRs,
  },
  {
    path: 'lumaraw/Cargo.toml',
    language: 'toml',
    summary: 'Zero-network Cargo manifest using eframe/egui 0.30, rawloader, rayon, kamadak-exif, rfd, serde_json, and winres.',
    content: cargoToml,
  },
  {
    path: 'lumaraw/src/main.rs',
    language: 'rust',
    summary: 'Native desktop window setup with single-instance handoff (--new-window opt-out), round 6-color gallery icon, and neutral-gray darkroom visuals.',
    content: mainRs,
  },
  {
    path: 'lumaraw/src/single_instance.rs',
    language: 'rust',
    summary: 'Native Windows OS kernel mutex + ephemeral loopback TCP + local inbox backup + Win32 foreground raise so opening another image reuses and focuses the open window.',
    content: singleInstanceRs,
  },
  {
    path: 'lumaraw/src/icon.rs',
    language: 'rust',
    summary: 'Procedural round 6-segment color ring (Blue/Red/Yellow/Blue/Green/Red) with inner square gallery symbol for egui::IconData and in-app UI.',
    content: iconRs,
  },
  {
    path: 'lumaraw/src/app.rs',
    language: 'rust',
    summary: 'Full eframe::App UI: single-instance reuse/focus, auto-sliding bottom filmstrip with filters, RGB/Y/R/G/B inspector, zoom-to-cursor, clamped arrow pan, Ctrl+←/→ Fit reset, Ctrl+N new window, F11 hover HUD, export & shortcuts modals.',
    content: appRs,
  },
  {
    path: 'lumaraw/src/decoder.rs',
    language: 'rust',
    summary: 'CFA-aware parallel RAW demosaicer (RGGB/BGGR/GRBG/GBRG) with CR3/embedded JPEG fallback, EXIF orientation, reactive LRU prefetch, and background thumbnail worker.',
    content: decoderRs,
  },
  {
    path: 'lumaraw/src/metadata.rs',
    language: 'rust',
    summary: 'Binary EXIF metadata & orientation parser via kamadak-exif plus 256-bin RGB/Luminance histogram with shadow/highlight clipping and mean luma stats.',
    content: metadataRs,
  },
  {
    path: 'lumaraw/src/exporter.rs',
    language: 'rust',
    summary: 'Bakes non-destructive rotation and flips into full-resolution PNG, JPEG (configurable quality), WebP, or TIFF via native file dialog.',
    content: exporterRs,
  },
  {
    path: 'lumaraw/src/storage.rs',
    language: 'rust',
    summary: 'Offline local JSON session persistence (%APPDATA%\\LumaRAW\\session.json) saving panel preferences, zoom lock, star ratings, and transforms.',
    content: storageRs,
  },
  {
    path: 'lumaraw/README.md',
    language: 'markdown',
    summary: 'Windows 64-bit build, Default Viewer installation, Inno Setup wizard guide, and keyboard reference.',
    content: readmeMd,
  },
];
