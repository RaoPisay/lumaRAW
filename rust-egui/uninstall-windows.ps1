<#
.SYNOPSIS
    Uninstalls LumaRAW and cleanly removes all Windows Default Image Viewer registry entries and shortcuts.
#>
$ErrorActionPreference = "SilentlyContinue"

$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\LumaRAW"
$StartMenuShortcut = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\LumaRAW.lnk"
$DesktopShortcut = Join-Path ([Environment]::GetFolderPath("Desktop")) "LumaRAW.lnk"

Write-Host "==> Removing LumaRAW shortcuts and Windows file associations..." -ForegroundColor Cyan

Remove-Item -Path $StartMenuShortcut -Force
Remove-Item -Path $DesktopShortcut -Force

Remove-ItemProperty -Path "HKCU:\Software\RegisteredApplications" -Name "LumaRAW"
Remove-Item -Path "HKCU:\Software\LumaRAW" -Recurse -Force
Remove-Item -Path "HKCU:\Software\Classes\LumaRAW.Image" -Recurse -Force
Remove-Item -Path "HKCU:\Software\Classes\Applications\lumaraw.exe" -Recurse -Force
Remove-Item -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\lumaraw.exe" -Recurse -Force
Remove-Item -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LumaRAW" -Recurse -Force

$Extensions = @(
    ".dng", ".cr2", ".cr3", ".nef", ".nrw", ".arw", ".srf", ".sr2",
    ".orf", ".rw2", ".raf", ".pef", ".srw", ".3fr", ".iiq", ".rwl",
    ".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"
)
foreach ($ext in $Extensions) {
    Remove-ItemProperty -Path "HKCU:\Software\Classes\$ext\OpenWithProgids" -Name "LumaRAW.Image"
}

if (Test-Path $InstallDir) {
    Remove-Item -Path $InstallDir -Recurse -Force
}
$IpcCacheDir = Join-Path $env:LOCALAPPDATA "LumaRAW\ipc"
if (Test-Path $IpcCacheDir) {
    Remove-Item -Path $IpcCacheDir -Recurse -Force
}

Add-Type -Namespace Win32 -Name ShellNotifyUninstall -MemberDefinition @"
[System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Auto, SetLastError = true)]
public static extern void SHChangeNotify(int wEventId, int uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);
"@
[Win32.ShellNotifyUninstall]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)

Write-Host "LumaRAW has been uninstalled." -ForegroundColor Green
