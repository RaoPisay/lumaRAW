# LumaRAW (Rust + egui)

A fast, zero-internet native local image and camera RAW viewer written in Rust with `eframe` / `egui`.

## Features

- **100% Offline**: Zero external network calls or telemetry. Reads local folders and files directly and saves preferences/ratings/transforms locally in `%APPDATA%\LumaRAW\session.json`.
- **Single Instance — Reuse & Focus**: Double-clicking photos in File Explorer reuses and focuses the open LumaRAW window instead of launching duplicates (press `Ctrl+N` or pass `--new-window` to open a second window side-by-side).
- **Native RAW Support**: Decodes `.dng`, `.cr2`, `.cr3`, `.nef`, `.nrw`, `.arw`, `.orf`, `.rw2`, `.raf`, `.pef`, `.srw`, `.3fr`, `.iiq`, `.rwl` with CFA-aware parallel Bayer demosaicing, embedded JPEG preview fallback, and automatic EXIF orientation alongside JPEG, PNG, WebP, TIFF, BMP, and GIF.
- **Smart Zoomed Panning & Switching**: When zoomed in or out, `Left`/`Right`/`Up`/`Down` pan smoothly across the image (clamped to bounds, `Shift + Arrow` for fine adjustment), `Ctrl + Left`/`Right` switches photos and resets to Fit, and `ESC` snaps back to original Fit (preserving rotations & flips) so `Left`/`Right` immediately resume photo switching.
- **Windows Default Viewer & Embedded Icon**: Includes a pure-Rust `build.rs` that generates and embeds a multi-resolution round 6-color circular-cut ring icon (Blue, Red, Yellow, Blue, Green, Red) with an inner square gallery symbol into `lumaraw.exe` and `assets\lumaraw.ico`, plus per-user PowerShell and Inno Setup installers registering LumaRAW in Windows Default Apps.
- **Non-Destructive Transforms + Disk Export**: Rotate (`R` / `Shift+R`), Flip (`H` / `V`), and bake transforms to PNG, JPEG (configurable quality), WebP, or TIFF (`E`).
- **Darkroom Culling**: Toggleable EXIF & 256-bin RGB/Luminance histogram (`I`), bottom filmstrip with format & rating filters (`B`), star ratings (`1`-`5`), slideshow (`Space`), and `F11` fullscreen.

## Build & Install on 64-bit Windows

### 1. One-Click Installable 64-bit Windows Setup `.exe`

```powershell
# Default: builds dist\lumaraw-win64.exe, auto-installs Inno Setup 6 via winget if missing,
# and creates the full graphical wizard dist\LumaRAW-Setup-x64.exe with embedded app icon
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -InstallInnoSetup

# Optional: skip Inno Setup and package with Windows' built-in IExpress instead
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -UseIExpress
```

### 2. Cloud Build (Zero Local Toolchain Required)

Push the unzipped `lumaraw/` folder to any GitHub repository and run the included **Build 64-bit Windows Installer (.exe)** GitHub Actions workflow (`.github/workflows/build-windows-installer.yml`) to download a ready-to-run `LumaRAW-Setup-x64.exe` built on a native `windows-latest` runner.

### 3. Direct Per-User Install (Without Setup Wizard)

```powershell
# Compiles dist\lumaraw-win64.exe, installs to %LocalAppData%\Programs\LumaRAW,
# creates shortcuts, registers 24 RAW & image formats, and opens Windows Default Apps
powershell -ExecutionPolicy Bypass -File .\install-windows.ps1

# Uninstall cleanly anytime
powershell -ExecutionPolicy Bypass -File .\uninstall-windows.ps1
```

### Cross-Compile 64-bit Windows `.exe` from Linux / macOS

```bash
chmod +x build-windows.sh
./build-windows.sh
# Output: dist/lumaraw-win64.exe
```

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Left` / `Right` | Previous / Next image at Fit; pan left / right when zoomed |
| `Up` / `Down` | Pan up / down when zoomed in or out |
| `Shift` + Arrows | Fine precision panning when zoomed |
| `Ctrl` + `Left` / `Right` | Previous / Next image & reset to original Fit |
| `Ctrl` + `+` / `-` | Zoom in / Zoom out |
| `ESC` | Reset zoom & pan to Fit (keeps rotate/flip); press again to exit `F11` |
| `0` or `F` | Fit image to viewport |
| `Shift+1` | 100% actual pixel magnification |
| `L` | Toggle Lock Zoom vs. Auto-Fit across photos |
| `F11` | Toggle Fullscreen darkroom mode |
| `R` / `Shift+R` | Rotate 90° clockwise / counter-clockwise |
| `H` / `V` | Flip horizontal / vertical |
| `1` – `5` | Set 1–5 star rating (repeat key to clear) |
| `Space` | Toggle Slideshow mode |
| `I` | Toggle EXIF & RGB Histogram inspector |
| `B` | Toggle Filmstrip thumbnail bar |
| `E` | Export transformed image to disk |
| `Ctrl` + `N` | Open a second LumaRAW window (`--new-window` CLI flag) |
