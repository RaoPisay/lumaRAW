<#
.SYNOPSIS
    Builds a single installable 64-bit Windows Setup executable (dist\LumaRAW-Setup-x64.exe).
.DESCRIPTION
    1. Compiles the 64-bit native Rust egui executable (dist\lumaraw-win64.exe) with embedded app icon.
    2. Packages it into a standalone installable Setup .exe using Inno Setup 6 (automatically installed
       via winget by default if missing, producing the full wizard with Start Menu/Desktop shortcuts,
       round 6-color gallery setup icon, and Windows Default Image Viewer registration).
    3. Falls back to Windows' built-in IExpress packager when -UseIExpress, -Offline, or
       -InstallInnoSetup:$false is passed and Inno Setup 6 is not present.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -InstallInnoSetup
    powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
    powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -UseIExpress
#>
[CmdletBinding()]
param(
    [switch]$InstallInnoSetup = $true,
    [switch]$UseIExpress,
    [switch]$Offline
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $ScriptDir

try {
    # Step 1: Compile 64-bit Windows release binary & generate multi-res assets\lumaraw.ico
    $BuildScript = Join-Path $ScriptDir "build-windows.ps1"
    if ($Offline) {
        & $BuildScript -Offline
    } else {
        & $BuildScript
    }

    $DistDir = Join-Path $ScriptDir "dist"
    $BuiltExe = Join-Path $DistDir "lumaraw-win64.exe"
    $SetupExe = Join-Path $DistDir "LumaRAW-Setup-x64.exe"

    if (-not (Test-Path $BuiltExe)) {
        throw "Expected compiled binary at $BuiltExe"
    }

    # Locate Inno Setup 6 compiler (iscc.exe)
    function Find-Iscc {
        $cmd = Get-Command iscc -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
        $candidates = @(
            "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
            "${env:ProgramFiles}\Inno Setup 6\ISCC.exe",
            "${env:LOCALAPPDATA}\Programs\Inno Setup 6\ISCC.exe"
        )
        foreach ($c in $candidates) {
            if ($c -and (Test-Path $c)) { return $c }
        }
        return $null
    }

    $IsccPath = $null
    if (-not $UseIExpress) {
        $IsccPath = Find-Iscc
        if (-not $IsccPath -and $InstallInnoSetup -and (-not $Offline)) {
            if (Get-Command winget -ErrorAction SilentlyContinue) {
                Write-Host "==> Installing Inno Setup 6 via winget..." -ForegroundColor Yellow
                winget install --id JRSoftware.InnoSetup -e --accept-source-agreements --accept-package-agreements
                $IsccPath = Find-Iscc
            }
        }
    }

    if ($IsccPath) {
        Write-Host "==> Compiling graphical Windows Setup wizard with Inno Setup..." -ForegroundColor Cyan
        & $IsccPath (Join-Path $ScriptDir "installer.iss")
        if ($LASTEXITCODE -ne 0) {
            throw "Inno Setup compilation failed with exit code $LASTEXITCODE."
        }
    } else {
        # Fallback: Built-in Windows IExpress self-extracting installer .exe (zero extra downloads)
        $IExpress = Join-Path $env:SystemRoot "System32\iexpress.exe"
        if (-not (Test-Path $IExpress)) {
            throw "Neither Inno Setup (ISCC.exe) nor Windows IExpress was found. Install Inno Setup 6 or re-run with -InstallInnoSetup."
        }

        Write-Host "==> Inno Setup not found; packaging standalone 64-bit installer via built-in Windows IExpress..." -ForegroundColor Yellow
        # Stage in a space-free folder under $env:TEMP because legacy iexpress.exe fails on paths containing spaces
        $StageDir = Join-Path ([System.IO.Path]::GetTempPath()) "lumaraw_iexpress_stage"
        if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
        New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

        Copy-Item $BuiltExe (Join-Path $StageDir "lumaraw-win64.exe") -Force
        Copy-Item (Join-Path $ScriptDir "install-windows.ps1") (Join-Path $StageDir "install-windows.ps1") -Force
        Copy-Item (Join-Path $ScriptDir "uninstall-windows.ps1") (Join-Path $StageDir "uninstall-windows.ps1") -Force

        $StagedFiles = @("lumaraw-win64.exe", "install-windows.ps1", "uninstall-windows.ps1", "run-setup.ps1")
        $IcoPath = Join-Path $ScriptDir "assets\lumaraw.ico"
        if (Test-Path $IcoPath) {
            Copy-Item $IcoPath (Join-Path $StageDir "lumaraw.ico") -Force
            $StagedFiles += "lumaraw.ico"
        }

        # Lightweight bootstrapper inside the self-extracting archive
        $BootstrapPs1 = @'
$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$DistSub = Join-Path $Here "dist"
$AssetsSub = Join-Path $Here "assets"
New-Item -ItemType Directory -Force -Path $DistSub | Out-Null
New-Item -ItemType Directory -Force -Path $AssetsSub | Out-Null
Copy-Item (Join-Path $Here "lumaraw-win64.exe") (Join-Path $DistSub "lumaraw-win64.exe") -Force
if (Test-Path (Join-Path $Here "lumaraw.ico")) {
    Copy-Item (Join-Path $Here "lumaraw.ico") (Join-Path $AssetsSub "lumaraw.ico") -Force
}
& (Join-Path $Here "install-windows.ps1")
'@
        Set-Content -Path (Join-Path $StageDir "run-setup.ps1") -Value $BootstrapPs1 -Encoding UTF8

        $FileStringLines = for ($i = 0; $i -lt $StagedFiles.Count; $i++) { "FILE$i=`"$($StagedFiles[$i])`"" }
        $FileRefLines = for ($i = 0; $i -lt $StagedFiles.Count; $i++) { "%FILE$i%=" }
        $StageSetupExe = Join-Path $StageDir "LumaRAW-Setup-x64.exe"

        $SedLines = @(
            "[Version]"
            "Class=IEXPRESS"
            "SEDVersion=3"
            "[Options]"
            "PackagePurpose=InstallApp"
            "ShowInstallProgramWindow=0"
            "HideExtractAnimation=0"
            "UseLongFileName=1"
            "InsideCompressed=0"
            "CAB_FixedSize=0"
            "CAB_ResvCodeSigning=0"
            "RebootMode=N"
            "InstallPrompt=%InstallPrompt%"
            "DisplayLicense=%DisplayLicense%"
            "FinishMessage=%FinishMessage%"
            "TargetName=%TargetName%"
            "FriendlyName=%FriendlyName%"
            "AppLaunched=%AppLaunched%"
            "PostInstallCmd=%PostInstallCmd%"
            "AdminQuietInstCmd=%AdminQuietInstCmd%"
            "UserQuietInstCmd=%UserQuietInstCmd%"
            "SourceFiles=SourceFiles"
            "[Strings]"
            "InstallPrompt=Install LumaRAW 64-bit offline RAW image viewer and register it in Windows Default Apps?"
            "DisplayLicense="
            "FinishMessage=LumaRAW 64-bit has been installed. You can now pick LumaRAW in Windows Default Apps."
            "TargetName=$StageSetupExe"
            "FriendlyName=LumaRAW 64-bit Installer"
            "AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -File run-setup.ps1"
            "PostInstallCmd=<None>"
            "AdminQuietInstCmd="
            "UserQuietInstCmd="
        ) + $FileStringLines + @(
            "[SourceFiles]"
            "SourceFiles0=$StageDir\"
            "[SourceFiles0]"
        ) + $FileRefLines

        $SedPath = Join-Path $StageDir "lumaraw.sed"
        [System.IO.File]::WriteAllText($SedPath, ($SedLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)

        $proc = Start-Process -FilePath $IExpress -ArgumentList "/N", "/Q", "`"$SedPath`"" -WorkingDirectory $StageDir -Wait -PassThru
        if ($proc.ExitCode -ne 0 -or -not (Test-Path $StageSetupExe)) {
            throw "IExpress packaging failed (exit code $($proc.ExitCode)). Tip: re-run with -InstallInnoSetup for the full graphical Windows Setup wizard."
        }
        Copy-Item -Path $StageSetupExe -Destination $SetupExe -Force
        Remove-Item -Recurse -Force $StageDir
    }

    if (-not (Test-Path $SetupExe)) {
        throw "Expected installer executable not found at $SetupExe"
    }

    $Info = Get-Item $SetupExe
    $SizeMB = [Math]::Round($Info.Length / 1MB, 2)
    $Hash = (Get-FileHash -Path $SetupExe -Algorithm SHA256).Hash

    Write-Host ""
    Write-Host "Installable 64-bit Windows Setup EXE created!" -ForegroundColor Green
    Write-Host "  Installer : $SetupExe"
    Write-Host "  Size      : $SizeMB MB"
    Write-Host "  SHA256    : $Hash"
}
finally {
    Pop-Location
}
