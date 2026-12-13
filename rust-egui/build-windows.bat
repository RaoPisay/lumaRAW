@echo off
setlocal enabledelayedexpansion

REM Builds a standalone 64-bit Windows executable (dist\lumaraw-win64.exe)
REM Usage:
REM   build-windows.bat
REM   build-windows.bat --offline

cd /d "%~dp0"

where cargo >nul 2>nul
if errorlevel 1 (
    echo [ERROR] cargo was not found on PATH. Install Rust via https://rustup.rs first.
    exit /b 1
)

set "TARGET=x86_64-pc-windows-msvc"
set "OFFLINE_FLAG="

if /I "%~1"=="--offline" (
    set "OFFLINE_FLAG=--offline"
    echo ==^> Offline mode enabled ^(using cached Cargo crates^).
) else (
    where rustup >nul 2>nul
    if not errorlevel 1 (
        echo ==^> Ensuring 64-bit Windows target %TARGET% is installed...
        rustup target add %TARGET%
        if errorlevel 1 exit /b 1
    )
)

echo ==^> Compiling LumaRAW 64-bit Windows release binary...
cargo build --release --target %TARGET% %OFFLINE_FLAG%
if errorlevel 1 (
    echo [ERROR] Cargo build failed.
    exit /b 1
)

if not exist "dist" mkdir "dist"
copy /Y "target\%TARGET%\release\lumaraw.exe" "dist\lumaraw-win64.exe" >nul
if errorlevel 1 (
    echo [ERROR] Failed to copy executable to dist\lumaraw-win64.exe
    exit /b 1
)

echo.
echo Build succeeded: %~dp0dist\lumaraw-win64.exe
endlocal
