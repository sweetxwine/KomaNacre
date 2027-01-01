; Builds the installer with Inno Setup 6. Run windows/build.ps1, which fills in Version and Source.
[Setup]
AppId={{8C0C6B0E-5B1F-4B0F-9B7C-6E7D0C5F3A21}
AppName=KomaNacre
AppVersion={#Version}
AppVerName=KomaNacre {#Version}
AppPublisher=Kenneth M
AppPublisherURL=https://github.com/sweetxwine/KomaNacre
VersionInfoVersion={#Version}
; Installs for the current person only, so Windows does not ask for an administrator.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\KomaNacre
DefaultGroupName=KomaNacre
DisableProgramGroupPage=yes
DisableDirPage=auto
AppMutex=KomaNacre.App
CloseApplications=yes
MinVersion=10.0.17763
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=app.ico
UninstallDisplayIcon={app}\KomaNacre.exe
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
OutputDir={#Output}
OutputBaseFilename=KomaNacre-Setup-{#Version}
LicenseFile=..\LICENSE
ChangesAssociations=yes

[Tasks]
Name: desktop; Description: "Create a desktop shortcut"
Name: cbz; Description: "Open CBZ files with KomaNacre"; Flags: unchecked

[InstallDelete]
; Files that an earlier version had and this one does not.
Type: filesandordirs; Name: "{app}\public"
Type: filesandordirs; Name: "{app}\page"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "{#WebView}"; DestDir: "{tmp}"; DestName: "webview2.exe"; Flags: deleteafterinstall; Check: NeedsWebView

[Icons]
Name: "{autoprograms}\KomaNacre"; Filename: "{app}\KomaNacre.exe"
Name: "{autodesktop}\KomaNacre"; Filename: "{app}\KomaNacre.exe"; Tasks: desktop

[Registry]
Root: HKCU; Subkey: "Software\Classes\KomaNacre.cbz"; ValueType: string; ValueData: "Comic archive"; Flags: uninsdeletekey; Tasks: cbz
Root: HKCU; Subkey: "Software\Classes\KomaNacre.cbz\DefaultIcon"; ValueType: string; ValueData: "{app}\KomaNacre.exe,0"; Tasks: cbz
Root: HKCU; Subkey: "Software\Classes\KomaNacre.cbz\shell\open\command"; ValueType: string; ValueData: """{app}\KomaNacre.exe"" ""%1"""; Tasks: cbz
Root: HKCU; Subkey: "Software\Classes\.cbz"; ValueType: string; ValueData: "KomaNacre.cbz"; Flags: uninsdeletevalue; Tasks: cbz

[Run]
Filename: "{tmp}\webview2.exe"; Parameters: "/silent /install"; StatusMsg: "Installing the Microsoft Edge WebView2 Runtime..."; Check: NeedsWebView
Filename: "{app}\KomaNacre.exe"; Description: "Start KomaNacre"; Flags: nowait postinstall skipifsilent

[Code]
function Has(Root: Integer; Key: String): Boolean;
var Version: String;
begin
  Result := RegQueryStringValue(Root, Key + '\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0');
end;
function NeedsWebView: Boolean;
begin
  Result := not (Has(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients') or Has(HKCU, 'Software\Microsoft\EdgeUpdate\Clients'));
end;
