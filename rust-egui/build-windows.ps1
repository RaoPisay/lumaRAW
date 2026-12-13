<#
.SYNOPSIS
    Builds a standalone 64-bit Windows executable (lumaraw-win64.exe) for LumaRAW.
.EXAMPLE
    .\build-windows.ps1
    .\build-windows.ps1 -Offline
    .\build-windows.ps1 -Toolchain gnu
#>
[CmdletBinding()]
param(
    [ValidateSet("msvc", "gnu")]
    [string]$Toolchain = "msvc",
    [switch]$Offline
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $ScriptDir

try {
    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
        throw "Rust toolchain (cargo) was not found on PATH. Install rustup from https://rustup.rs first."
    }

    $Target = if ($Toolchain -eq "gnu") { "x86_64-pc-windows-gnu" } else { "x86_64-pc-windows-msvc" }
    Write-Host "==> Target architecture: $Target (64-bit Windows)" -ForegroundColor Cyan

    if ((Get-Command rustup -ErrorAction SilentlyContinue) -and (-not $Offline)) {
        $InstalledTargets = rustup target list --installed
        if ($InstalledTargets -notcontains $Target) {
            Write-Host "==> Adding Rust target $Target..." -ForegroundColor Yellow
            rustup target add $Target
            if ($LASTEXITCODE -ne 0) { throw "Failed to install Rust target $Target." }
        }
    }

    $CargoArgs = @("build", "--release", "--target", $Target)
    if ($Offline) {
        $CargoArgs += "--offline"
        Write-Host "==> Running offline Cargo build (using local cache/vendor)..." -ForegroundColor Yellow
    } else {
        Write-Host "==> Compiling optimized 64-bit release binary..." -ForegroundColor Cyan
    }

    & cargo @CargoArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Cargo build failed with exit code $LASTEXITCODE."
    }

    $BuiltExe = Join-Path $ScriptDir "target\$Target\release\lumaraw.exe"
    if (-not (Test-Path $BuiltExe)) {
        throw "Expected binary not found at $BuiltExe"
    }

    $DistDir = Join-Path $ScriptDir "dist"
    New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

    $OutExe = Join-Path $DistDir "lumaraw-win64.exe"
    Copy-Item -Path $BuiltExe -Destination $OutExe -Force

    $FileInfo = Get-Item $OutExe
    $SizeMB = [Math]::Round($FileInfo.Length / 1MB, 2)
    $Hash = (Get-FileHash -Path $OutExe -Algorithm SHA256).Hash

    Write-Host ""
    Write-Host "Build succeeded!" -ForegroundColor Green
    Write-Host "  Output : $OutExe"
    Write-Host "  Size   : $SizeMB MB"
    Write-Host "  SHA256 : $Hash"
}
finally {
    Pop-Location
}
