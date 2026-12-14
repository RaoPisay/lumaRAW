# LumaRAW — Offline Local RAW & Photography Viewer

**LumaRAW** is a fast, 100% offline local image and camera RAW viewer designed with a true neutral-gray darkroom aesthetic (`#0D0D0D` canvas, `#141414` chrome, `#E5A93C` safelight amber accents).

This repository contains two synchronized deliverables:
1. **Native 64-bit Windows Desktop App (`rust-egui/`)** — Built in Rust with `eframe` / `egui 0.30`, multi-threaded Bayer CFA RAW demosaicing, Windows Single-Instance Reuse & Focus, custom embedded round 6-color gallery icon, and one-click Windows Setup `.exe` installers.
2. **Interactive Offline Browser Preview (`src/`)** — Built with React 19, Vite, and Tailwind CSS v4 so you can test the darkroom UX, open local folders/RAW files directly in the browser, inspect EXIF & RGB histograms, export transformed images, and download the complete `lumaraw-rust-egui.zip` desktop Cargo project.

---

## Download Ready-to-Use Windows 64-bit Executables

| Package | Type | Direct Download |
| --- | --- | --- |
| **`LumaRAW-Setup-x64.exe`** | **Installer** (Start Menu/Desktop shortcuts, Windows Default Image Viewer registration & clean uninstaller) | [Download Installer (`LumaRAW-Setup-x64.exe`)](https://github.com/RaoPisay/lumaRAW/raw/main/LumaRAW-Setup-x64.exe) |
| **`lumaraw-win64.exe`** | **Direct Plug & Play** (Standalone portable 64-bit executable — run immediately with no installation) | [Download Portable EXE (`lumaraw-win64.exe`)](https://github.com/RaoPisay/lumaRAW/raw/main/lumaraw-win64.exe) |

---

## Core Capabilities

- **100% Offline & Local**: Zero external network calls, zero remote fonts or CDNs, and zero telemetry.
- **Native Camera RAW & Raster Support**:
  - **17 RAW formats**: `.dng`, `.cr2`, `.cr3`, `.nef`, `.nrw`, `.arw`, `.srf`, `.sr2`, `.orf`, `.rw2`, `.raf`, `.pef`, `.srw`, `.3fr`, `.fff`, `.iiq`, `.rwl`
  - **8 Raster formats**: `.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, `.gif`, `.tif`, `.tiff`
- **Single Instance — Reuse & Focus *(Desktop App)***: Double-clicking a photo in Windows File Explorer reuses and brings the already-open LumaRAW window to the front using a native Windows OS kernel mutex (`Local\LumaRAW_SingleInstance_v1`), dynamic loopback IPC, local inbox backup, and Win32 foreground activation. Press `Ctrl + N` (or pass `--new-window`) to open a separate window side-by-side.
- **Auto-Sliding Filmstrip & Culling Filters**: Bottom thumbnail rail (`B`) automatically slides to center the selected image, with format filters (`All`, `RAW Only`, `Raster`) and star rating filters (`Any`, `1★+`–`5★`).
- **EXIF Metadata & 256-Bin Histogram**: Toggleable right inspector (`I`) with `RGB`, `Y` (Luminance), `R`, `G`, and `B` channel views, black/white clipping stats, mean luminance, clickable 5-star ratings, and full EXIF camera/exposure telemetry.
- **Non-Destructive Transforms & Disk Export**: Rotate 90° CW/CCW (`R` / `Shift + R`), flip H/V (`H` / `V`), and export baked full-resolution **PNG**, **JPEG** (adjustable quality), **WebP**, or **TIFF** files (`E`).
- **Offline Session Persistence**: Saves panel state, zoom-lock preference, slideshow interval, star ratings, and transforms locally (`%APPDATA%\LumaRAW\session.json` on desktop; `localStorage` in web preview).
- **Round 6-Color Gallery App Icon**: Synchronized across the web favicon (`index.html`, `public/favicon.ico`), in-app UI, HiDPI desktop titlebar/taskbar, embedded `.exe` resource (`rust-egui/build.rs`), `rust-egui/assets/lumaraw.ico`, Windows Setup wizard, and Windows Default Apps entries.

---

## Shortcuts Page & Mouse Controls

Press **`?`** (or click **Shortcuts** in the top bar) to open the in-app **Keyboard Shortcuts** page anytime.

### Navigation & Zoom

| Key | Action |
| --- | --- |
| `←` / `→` | Previous / Next image at Fit; pan left / right when zoomed |
| `↑` / `↓` | Pan up / down when zoomed in or out |
| `Shift` + `Arrows` | Fine precision panning (`20px`) when zoomed |
| `Ctrl` + `←` / `→` | Previous / Next image & reset cleanly to original Fit |
| `Ctrl` + `+` / `-` | Zoom in / Zoom out smoothly |
| `ESC` | Layered reset: close modal → reset zoom & pan to Fit (keeps rotate/flip) → exit `F11` fullscreen |
| `0` or `F` | Fit image cleanly to window |
| `Shift` + `1` | 100% actual pixel magnification (`1:1`) |
| `L` | Toggle Lock Zoom vs. Auto-Fit across photo switches |

### Mouse Controls

| Input | Action |
| --- | --- |
| **Mouse Wheel** | Zoom directly toward the cursor |
| **Click & Drag** | Pan image smoothly when zoomed (clamped to bounds) |
| **Double-Click** | Toggle between Fit and 100% (`1:1`) view |
| **Drag & Drop** | Drop local folders or RAW/image files to open offline |

### Transforms, Darkroom & Window Controls

| Key | Action |
| --- | --- |
| `F11` | Toggle distraction-free Fullscreen darkroom mode |
| `R` / `Shift` + `R` | Rotate 90° clockwise / counter-clockwise |
| `H` / `V` | Flip horizontal / Flip vertical |
| `1` – `5` | Assign 1–5 star rating (repeat key to clear) |
| `Space` | Start / Pause slideshow (`2s` / `3s` / `5s` / `8s`) |
| `I` | Toggle EXIF metadata & RGB histogram inspector |
| `B` | Toggle bottom auto-sliding filmstrip & filter rail |
| `E` | Export rotated & flipped image to disk |
| `?` | Open / Close the Keyboard Shortcuts page |
| `Ctrl` + `N` | Open a second LumaRAW window (`--new-window`, Desktop app) |

---

## Building the 64-bit Windows Desktop App & Installer

Inside `rust-egui/` (or after unzipping `lumaraw-rust-egui.zip` downloaded via the **Rust egui** button in the top bar):

```powershell
# Default: compiles dist\lumaraw-win64.exe, auto-installs Inno Setup 6 via winget if missing,
# and creates the installable 64-bit Windows Setup wizard: dist\LumaRAW-Setup-x64.exe
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -InstallInnoSetup
```

Additional build options are documented in [`rust-egui/README.md`](rust-egui/README.md), including:
- Windows built-in IExpress packaging (`-UseIExpress`)
- Automated cloud builds via GitHub Actions (`.github/workflows/build-windows-installer.yml`)
- Direct per-user PowerShell install/uninstall (`install-windows.ps1` / `uninstall-windows.ps1`)
- Linux/macOS MinGW-w64 cross-compilation (`build-windows.sh`)

---

## Running the Browser Preview Locally

```bash
npm install
npm run dev      # Starts Vite dev server on http://localhost:3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Production bundle -> dist/
```
