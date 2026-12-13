# LumaRAW — Offline Local RAW & Photography Viewer (Rust + egui)

**LumaRAW** is a fast, 100% offline native desktop image and camera RAW viewer written in Rust with `eframe` / `egui`. Designed with a color-neutral darkroom interface (`#0D0D0D` canvas, `#141414` panels, `#E5A93C` safelight amber accents) so surrounding chrome never introduces a color cast while culling or inspecting photographs.

---

## Key Features

- **100% Offline & Private**: Zero internet calls, zero cloud dependencies, and zero telemetry. Reads local folders and files directly from disk and stores preferences, star ratings, and non-destructive transforms locally in `%APPDATA%\LumaRAW\session.json` (`~/.config/lumaraw/session.json` on Unix).
- **Single Instance — Reuse & Focus**: Uses a native Windows OS kernel mutex (`Local\LumaRAW_SingleInstance_v1`), dynamic loopback IPC, local inbox fallback, and Win32 foreground activation so double-clicking another photo in File Explorer reuses and raises the open LumaRAW window instead of launching duplicate processes. Switching to a photo in the same folder preserves your thumbnail cache; press `Ctrl + N` (or pass `--new-window`) anytime you want a second side-by-side window.
- **Native Camera RAW & Raster Pipeline**:
  - Multi-threaded CFA-aware Bayer RAW demosaicing (`rawloader` + `rayon`) supporting `RGGB`, `BGGR`, `GRBG`, and `GBRG` sensor layouts.
  - Automatic embedded full-resolution JPEG preview fallback for `.CR3` and newer camera sensors.
  - Automatic EXIF Orientation correction (tags 1–8) so portrait shots always open upright.
  - Background LRU prev/next frame prefetching (8-frame protected cache) for instant photo switching.
- **Smart Zoomed Navigation & Layered `ESC`**:
  - At original **Fit**, `Left` / `Right` switch previous and next photos.
  - While zoomed in or out, `Left` / `Right` / `Up` / `Down` pan smoothly across the image (clamped to bounds), with `Shift + Arrow` for fine precision adjustment (`20px` vs. `96px`).
  - `Ctrl + Left` / `Ctrl + Right` always switch to the previous/next photo and reset cleanly back to original **Fit** so plain `Left` / `Right` immediately resume switching photos.
  - Layered `ESC` behavior: closes open dialogs first → resets zoom & pan to original **Fit** (keeping rotations & flips intact) → exits `F11` fullscreen.
- **Auto-Sliding Filmstrip & Culling Filters**: Toggleable bottom thumbnail bar (`B`) with format filters (`All`, `RAW Only`, `Raster`), minimum star rating filters (`Any`, `1★+`–`5★`), lazy viewport-prioritized thumbnail decoding, and automatic centering (`scroll_to_me`) whenever the selected image changes.
- **EXIF Metadata & 256-Bin RGB / Luminance Histogram**: Toggleable right inspector (`I`) displaying `RGB`, `Y` (Luminance), `R`, `G`, and `B` histogram views, shadow/highlight clipping percentages, mean luminance, clickable 5-star ratings, camera/lens/exposure telemetry, dimensions, file size, decode mode, and color space.
- **Non-Destructive Transforms & Full-Resolution Disk Export**: Rotate 90° CW/CCW (`R` / `Shift + R`), flip horizontally/vertically (`H` / `V`), and bake transforms to full-resolution **PNG**, **JPEG** (configurable 60–100% quality), **WebP**, or **TIFF** via the Export dialog (`E`).
- **Windows Default Image Viewer & Custom App Icon**: Pure-Rust `build.rs` generates and embeds a multi-resolution (16, 32, 48, 256px) round 6-color circular-cut ring icon (`Blue`, `Red`, `Yellow`, `Blue`, `Green`, `Red`) framing an inner square gallery emblem into `lumaraw.exe`, `assets\lumaraw.ico`, the Inno Setup wizard, Start Menu/Desktop shortcuts, and Windows Default Apps registrations.

---

## Supported File Formats

| Category | Extensions |
| --- | --- |
| **Camera RAW (17)** | `.dng`, `.cr2`, `.cr3`, `.nef`, `.nrw`, `.arw`, `.srf`, `.sr2`, `.orf`, `.rw2`, `.raf`, `.pef`, `.srw`, `.3fr`, `.fff`, `.iiq`, `.rwl` |
| **Standard Raster (8)** | `.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, `.gif`, `.tif`, `.tiff` |
| **Export Formats (4)** | `.png` (lossless), `.jpg` (quality 60–100%), `.webp`, `.tiff` |

---

## Keyboard Shortcuts & Mouse Controls

Press **`?`** (or click **`?`** in the top toolbar) inside LumaRAW at any time to open the built-in **Keyboard Shortcuts** page.

### Navigation & Zoom

| Shortcut | Action |
| --- | --- |
| `Left` / `Right` | Previous / Next photo at Fit; pan left / right when zoomed |
| `Up` / `Down` | Pan up / down when zoomed in or out |
| `Shift` + `Arrows` | Fine precision panning (`20px` step) when zoomed |
| `Ctrl` + `Left` / `Right` | Switch to previous / next photo & reset to original Fit |
| `Ctrl` + `+` (or `=`) / `-` | Zoom in / Zoom out smoothly |
| `Ctrl` + `0`, `0`, or `F` | Reset zoom & pan cleanly to Fit window |
| `Shift` + `1` | 100% actual pixel magnification (`1:1`) |
| `ESC` | Layered reset: close modal → reset zoom & pan to Fit (keeps rotate/flip) → exit `F11` fullscreen |
| `L` | Toggle **Lock Zoom** vs. **Auto-Fit** when switching photos |

### Mouse Controls

| Input | Action |
| --- | --- |
| **Mouse Wheel** | Zoom smoothly directly toward the cursor position |
| **Click & Drag** | Pan across the image (clamped to bounds) |
| **Double-Click Canvas** | Toggle between **Fit** and **100%** (`1:1`) magnification |
| **Drag & Drop** | Drop any local folder or image/RAW file onto the window to open offline |

### Transforms, Culling & Workspace Panels

| Shortcut | Action |
| --- | --- |
| `R` / `Shift` + `R` | Rotate 90° clockwise / counter-clockwise (non-destructive) |
| `H` / `V` | Flip horizontally / vertically (non-destructive) |
| `1` – `5` | Assign 1–5 star rating (press the same number again to clear) |
| `Space` | Start / Pause automatic slideshow (`2s`, `3s`, `5s`, or `8s` interval) |
| `I` | Toggle right EXIF metadata & 256-bin RGB/Luminance histogram inspector |
| `B` | Toggle bottom auto-sliding filmstrip & filter rail |
| `E` | Open **Export Image to Disk** dialog (PNG / JPEG / WebP / TIFF) |
| `F11` | Toggle distraction-free Fullscreen darkroom (hover top edge for HUD) |
| `?` | Open / Close the in-app **Keyboard Shortcuts** page |
| `Ctrl` + `N` | Open a separate LumaRAW window (`--new-window`) for side-by-side comparison |

---

## Build & Install on 64-bit Windows

### Prerequisites
- Install the Rust toolchain (`x86_64-pc-windows-msvc`) from [rustup.rs](https://rustup.rs) (with Visual Studio C++ Build Tools).

### 1. One-Click Installable 64-bit Windows Setup `.exe` *(Default / Recommended)*

```powershell
# Compiles dist\lumaraw-win64.exe (with embedded multi-res icon),
# auto-installs Inno Setup 6 via winget if not present,
# and builds the graphical Setup wizard: dist\LumaRAW-Setup-x64.exe
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -InstallInnoSetup
```

Run `dist\LumaRAW-Setup-x64.exe` to install LumaRAW, create Start Menu & Desktop shortcuts, register all 24+ RAW & image formats in Windows Default Apps, and optionally open **Windows Settings → Apps → Default apps**.

```powershell
# Optional: package with Windows' built-in IExpress instead of Inno Setup
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -UseIExpress

# Optional: offline Cargo build (uses existing local Cargo cache)
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -Offline
```

### 2. Cloud Build via GitHub Actions *(Zero Local Tools Required)*

Push the extracted `lumaraw/` folder to a GitHub repository and trigger the included **Build 64-bit Windows Installer (.exe)** workflow (`.github/workflows/build-windows-installer.yml`) under the **Actions** tab. A native `windows-latest` runner compiles and uploads both `LumaRAW-Setup-x64.exe` and `lumaraw-win64.exe` as downloadable artifacts.

### 3. Direct Per-User Install & Uninstall (PowerShell)

```powershell
# Builds dist\lumaraw-win64.exe, installs to %LocalAppData%\Programs\LumaRAW,
# creates shortcuts, registers Windows Default Apps, and opens Default Apps settings
powershell -ExecutionPolicy Bypass -File .\install-windows.ps1

# Cleanly removes binaries, shortcuts, IPC cache, and all HKCU registry keys
powershell -ExecutionPolicy Bypass -File .\uninstall-windows.ps1
```

### 4. Standalone Executable Only / Cross-Compile

```powershell
# Windows PowerShell -> dist\lumaraw-win64.exe
powershell -ExecutionPolicy Bypass -File .\build-windows.ps1
```

```cmd
:: Windows Command Prompt -> dist\lumaraw-win64.exe
build-windows.bat
```

```bash
# Linux / macOS cross-compile via MinGW-w64 -> dist/lumaraw-win64.exe
chmod +x build-windows.sh
./build-windows.sh
```

---

## Command-Line Usage & Local Data Paths

```powershell
# Open a specific photo or folder (reuses & focuses existing window if already open)
lumaraw.exe "C:\Photos\DSC00421.ARW"
lumaraw.exe "C:\Photos\Session01"

# Force a brand-new independent window (same as pressing Ctrl+N)
lumaraw.exe --new-window "C:\Photos\DSC00422.ARW"
```

| Path | Purpose |
| --- | --- |
| `%APPDATA%\LumaRAW\session.json` | Saved panel preferences, zoom-lock mode, slideshow interval, star ratings, and non-destructive transforms |
| `%LOCALAPPDATA%\LumaRAW\ipc\` | Ephemeral local single-instance handoff port & firewall-safe inbox directory (cleaned on uninstall) |
| `%LOCALAPPDATA%\Programs\LumaRAW\` | Default per-user installation folder (`lumaraw.exe` + `lumaraw.ico`) |

---

## Project Structure

```text
lumaraw/
├── Cargo.toml                                # Zero-internet Rust manifest (eframe/egui 0.30, rawloader, rayon, kamadak-exif, rfd, serde_json, winres)
├── build.rs                                  # Pure-Rust compile-time multi-res .ico generator & Windows resource embedder
├── assets/lumaraw.ico                        # Multi-resolution (16/32/48/256px) round 6-color gallery app icon
├── build-installer.ps1                       # One-click 64-bit Windows Setup .exe packager (Inno Setup 6 default / IExpress fallback)
├── build-windows.ps1                         # Standalone 64-bit Windows .exe release builder (PowerShell)
├── build-windows.bat                         # Standalone 64-bit Windows .exe release builder (CMD)
├── build-windows.sh                          # Linux/macOS MinGW-w64 cross-compilation script
├── install-windows.ps1                       # Per-user Windows installer & Default Image Viewer registry setup
├── uninstall-windows.ps1                     # Clean per-user Windows uninstaller
├── installer.iss                             # Inno Setup 6 wizard script (dist\LumaRAW-Setup-x64.exe)
├── .github/workflows/build-windows-installer.yml  # Automated GitHub Actions Windows 64-bit installer workflow
└── src/
    ├── main.rs                               # Entry point, CLI parsing (--new-window), single-instance handoff, darkroom visuals
    ├── single_instance.rs                    # Windows OS kernel mutex + dynamic loopback IPC + inbox backup + Win32 focus raise
    ├── icon.rs                               # Procedural round 6-color gallery icon for HiDPI window/taskbar & in-app toolbar
    ├── app.rs                                # Main eframe::App UI: canvas, toolbar, auto-sliding filmstrip, inspector, modals, shortcuts
    ├── decoder.rs                            # CFA-aware parallel RAW demosaicer, CR3/JPEG fallback, EXIF orientation, LRU & thumbnail workers
    ├── metadata.rs                           # Binary EXIF & orientation parser (kamadak-exif) + 256-bin RGB/Luma histogram engine
    ├── exporter.rs                           # Non-destructive transform baking & PNG/JPEG/WebP/TIFF disk exporter
    └── storage.rs                            # Offline JSON session persistence
```
