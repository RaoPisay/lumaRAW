; Inno Setup 6 script for LumaRAW 64-bit Windows Setup Wizard (dist\LumaRAW-Setup-x64.exe)
; Build prerequisites:
;   1. Run .\build-windows.ps1 (creates dist\lumaraw-win64.exe and assets\lumaraw.ico)
;   2. Compile with Inno Setup: iscc installer.iss

#define MyAppName "LumaRAW"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "LumaRAW"
#define MyAppExeName "lumaraw.exe"

[Setup]
AppId={{8E2D73F4-4B9E-4D62-9A0E-7F8B41A2C9D1}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=dist
OutputBaseFilename=LumaRAW-Setup-x64
SetupIconFile=assets\lumaraw.ico
UninstallDisplayIcon={app}\lumaraw.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ChangesAssociations=yes
CloseApplications=yes
CloseApplicationsFilter=lumaraw.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "associate"; Description: "Register LumaRAW in Windows Default Apps (RAW && standard image formats)"; GroupDescription: "File Associations"

[Files]
Source: "dist\lumaraw-win64.exe"; DestDir: "{app}"; DestName: "{#MyAppExeName}"; Flags: ignoreversion
Source: "assets\lumaraw.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\lumaraw.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\lumaraw.ico"; Tasks: desktopicon

[Registry]
; ProgID and Open Command
Root: HKA; Subkey: "Software\Classes\LumaRAW.Image"; ValueType: string; ValueName: ""; ValueData: "LumaRAW Image"; Flags: uninsdeletekey; Tasks: associate
Root: HKA; Subkey: "Software\Classes\LumaRAW.Image"; ValueType: string; ValueName: "FriendlyTypeName"; ValueData: "LumaRAW Image"; Tasks: associate
Root: HKA; Subkey: "Software\Classes\LumaRAW.Image\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\lumaraw.ico"""; Tasks: associate
Root: HKA; Subkey: "Software\Classes\LumaRAW.Image\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""; Tasks: associate

; Windows Default Apps Capabilities & RegisteredApplications
Root: HKA; Subkey: "Software\LumaRAW\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "LumaRAW"; Flags: uninsdeletekey; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Fast offline local RAW and photography viewer."; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: """{app}\lumaraw.ico"""; Tasks: associate
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "LumaRAW"; ValueData: "Software\LumaRAW\Capabilities"; Flags: uninsdeletevalue; Tasks: associate

; Camera RAW file associations
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".dng"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".cr2"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".cr3"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".nef"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".nrw"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".arw"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".orf"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".rw2"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".raf"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pef"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".srw"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".3fr"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".iiq"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".rwl"; ValueData: "LumaRAW.Image"; Tasks: associate

; Standard raster image associations
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".jpg"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".jpeg"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".png"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".webp"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".bmp"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".gif"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".tif"; ValueData: "LumaRAW.Image"; Tasks: associate
Root: HKA; Subkey: "Software\LumaRAW\Capabilities\FileAssociations"; ValueType: string; ValueName: ".tiff"; ValueData: "LumaRAW.Image"; Tasks: associate

; Open With Progids for quick context menu support
Root: HKA; Subkey: "Software\Classes\.dng\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.cr2\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.cr3\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.nef\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.arw\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.raf\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.orf\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.rw2\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.jpg\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.jpeg\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.png\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.webp\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.tif\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate
Root: HKA; Subkey: "Software\Classes\.tiff\OpenWithProgids"; ValueType: string; ValueName: "LumaRAW.Image"; ValueData: ""; Flags: uninsdeletevalue; Tasks: associate

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\LumaRAW\ipc"

[Run]
Filename: "ms-settings:defaultapps"; Description: "Open Windows Default Apps to set LumaRAW as your default image viewer"; Flags: shellexec postinstall skipifsilent; Tasks: associate
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent unchecked
