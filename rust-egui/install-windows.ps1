<#
.SYNOPSIS
    Installs LumaRAW (64-bit Windows) per-user and registers it as a Windows Default Image Viewer.
.EXAMPLE
    .\install-windows.ps1
    .\install-windows.ps1 -NoDefaultAppsPrompt
#>
[CmdletBinding()]
param(
    [switch]$NoDesktopShortcut,
    [switch]$NoDefaultAppsPrompt,
    [switch]$Offline
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuiltExe = Join-Path $ScriptDir "dist\lumaraw-win64.exe"

if (-not (Test-Path $BuiltExe)) {
    Write-Host "==> dist\lumaraw-win64.exe not found. Building 64-bit Windows binary first..." -ForegroundColor Yellow
    $BuildScript = Join-Path $ScriptDir "build-windows.ps1"
    if ($Offline) {
        & $BuildScript -Offline
    } else {
        & $BuildScript
    }
}

$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\LumaRAW"
$TargetExe = Join-Path $InstallDir "lumaraw.exe"
$UninstallCopy = Join-Path $InstallDir "uninstall-windows.ps1"

Write-Host "==> Installing LumaRAW to $InstallDir..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -Path $BuiltExe -Destination $TargetExe -Force

$SourceIcon = Join-Path $ScriptDir "assets\lumaraw.ico"
$InstalledIcon = Join-Path $InstallDir "lumaraw.ico"
if (Test-Path $SourceIcon) {
    Copy-Item -Path $SourceIcon -Destination $InstalledIcon -Force
}
$IconRef = if (Test-Path $InstalledIcon) { $InstalledIcon } else { "$TargetExe,0" }

$SourceUninstaller = Join-Path $ScriptDir "uninstall-windows.ps1"
if (Test-Path $SourceUninstaller) {
    Copy-Item -Path $SourceUninstaller -Destination $UninstallCopy -Force
}

# Create Start Menu & optional Desktop shortcuts with embedded app icon
$WshShell = New-Object -ComObject WScript.Shell
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$StartShortcut = $WshShell.CreateShortcut((Join-Path $StartMenuDir "LumaRAW.lnk"))
$StartShortcut.TargetPath = $TargetExe
$StartShortcut.WorkingDirectory = $InstallDir
$StartShortcut.IconLocation = $IconRef
$StartShortcut.Description = "LumaRAW Offline Local RAW Image Viewer"
$StartShortcut.Save()

if (-not $NoDesktopShortcut) {
    $DesktopDir = [Environment]::GetFolderPath("Desktop")
    $DesktopShortcut = $WshShell.CreateShortcut((Join-Path $DesktopDir "LumaRAW.lnk"))
    $DesktopShortcut.TargetPath = $TargetExe
    $DesktopShortcut.WorkingDirectory = $InstallDir
    $DesktopShortcut.IconLocation = $IconRef
    $DesktopShortcut.Description = "LumaRAW Offline Local RAW Image Viewer"
    $DesktopShortcut.Save()
}

# Register ProgID, Capabilities, and Windows Default Apps (HKCU - zero admin required)
$Extensions = @(
    ".dng", ".cr2", ".cr3", ".nef", ".nrw", ".arw", ".srf", ".sr2",
    ".orf", ".rw2", ".raf", ".pef", ".srw", ".3fr", ".iiq", ".rwl",
    ".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"
)

$ProgIdKey = "HKCU:\Software\Classes\LumaRAW.Image"
New-Item -Path "$ProgIdKey\DefaultIcon" -Force | Out-Null
New-Item -Path "$ProgIdKey\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path $ProgIdKey -Name "(default)" -Value "LumaRAW Image"
Set-ItemProperty -Path $ProgIdKey -Name "FriendlyTypeName" -Value "LumaRAW Image"
Set-ItemProperty -Path "$ProgIdKey\DefaultIcon" -Name "(default)" -Value "`"$IconRef`""
Set-ItemProperty -Path "$ProgIdKey\shell\open\command" -Name "(default)" -Value "`"$TargetExe`" `"%1`""

# Register Applications\lumaraw.exe for "Open with" menu
$AppKey = "HKCU:\Software\Classes\Applications\lumaraw.exe"
New-Item -Path "$AppKey\shell\open\command" -Force | Out-Null
New-Item -Path "$AppKey\SupportedTypes" -Force | Out-Null
Set-ItemProperty -Path $AppKey -Name "FriendlyAppName" -Value "LumaRAW"
Set-ItemProperty -Path "$AppKey\shell\open\command" -Name "(default)" -Value "`"$TargetExe`" `"%1`""

# Register Capabilities & RegisteredApplications so Windows Settings -> Default Apps lists LumaRAW
$CapKey = "HKCU:\Software\LumaRAW\Capabilities"
$AssocKey = "$CapKey\FileAssociations"
New-Item -Path $AssocKey -Force | Out-Null
Set-ItemProperty -Path $CapKey -Name "ApplicationName" -Value "LumaRAW"
Set-ItemProperty -Path $CapKey -Name "ApplicationDescription" -Value "Fast offline local RAW and photography viewer."
Set-ItemProperty -Path $CapKey -Name "ApplicationIcon" -Value "`"$IconRef`""

foreach ($ext in $Extensions) {
    Set-ItemProperty -Path $AssocKey -Name $ext -Value "LumaRAW.Image"
    Set-ItemProperty -Path "$AppKey\SupportedTypes" -Name $ext -Value ""
    $OpenWithKey = "HKCU:\Software\Classes\$ext\OpenWithProgids"
    New-Item -Path $OpenWithKey -Force | Out-Null
    New-ItemProperty -Path $OpenWithKey -Name "LumaRAW.Image" -PropertyType String -Value "" -Force | Out-Null
}

New-Item -Path "HKCU:\Software\RegisteredApplications" -Force | Out-Null
Set-ItemProperty -Path "HKCU:\Software\RegisteredApplications" -Name "LumaRAW" -Value "Software\LumaRAW\Capabilities"

# Register App Paths & Installed Apps entry
$AppPathsKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\lumaraw.exe"
New-Item -Path $AppPathsKey -Force | Out-Null
Set-ItemProperty -Path $AppPathsKey -Name "(default)" -Value $TargetExe
Set-ItemProperty -Path $AppPathsKey -Name "Path" -Value $InstallDir

$UninstallRegKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LumaRAW"
New-Item -Path $UninstallRegKey -Force | Out-Null
Set-ItemProperty -Path $UninstallRegKey -Name "DisplayName" -Value "LumaRAW"
Set-ItemProperty -Path $UninstallRegKey -Name "DisplayVersion" -Value "1.0.0"
Set-ItemProperty -Path $UninstallRegKey -Name "Publisher" -Value "LumaRAW"
Set-ItemProperty -Path $UninstallRegKey -Name "DisplayIcon" -Value "`"$IconRef`""
Set-ItemProperty -Path $UninstallRegKey -Name "InstallLocation" -Value $InstallDir
Set-ItemProperty -Path $UninstallRegKey -Name "UninstallString" -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$UninstallCopy`""
Set-ItemProperty -Path $UninstallRegKey -Name "NoModify" -Type DWord -Value 1
Set-ItemProperty -Path $UninstallRegKey -Name "NoRepair" -Type DWord -Value 1

# Notify Windows Shell to refresh file icons and Open With lists immediately
Add-Type -Namespace Win32 -Name ShellNotify -MemberDefinition @"
[System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Auto, SetLastError = true)]
public static extern void SHChangeNotify(int wEventId, int uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);
"@
[Win32.ShellNotify]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)

Write-Host ""
Write-Host "LumaRAW installed successfully!" -ForegroundColor Green
Write-Host "  Executable : $TargetExe"
Write-Host "  Registered : $($Extensions.Count) RAW & standard image formats"
Write-Host "  Next step  : Choose LumaRAW in Windows Settings -> Apps -> Default apps (or right-click any photo -> Open with)."

if (-not $NoDefaultAppsPrompt) {
    Start-Process "ms-settings:defaultapps"
}
