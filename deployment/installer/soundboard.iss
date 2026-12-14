; soundboard.iss - The Soundboard's setup (Inno Setup 6), built by deployment\build.ps1 (release.bat):
;   ISCC.exe /DAppVersion=1.0.0 /DAppDir=...\build\Soundboard /DOutputDir=...\dist /DImages=...\build\images soundboard.iss
;
; One Soundboard-Setup-<version>.exe with the usual wizard: where to install (default %LOCALAPPDATA%\Programs\Soundboard,
; no admin rights), shortcuts on the desktop and in the Start menu, "start now" at the end. A newer setup updates an
; installed Soundboard in place; a running one is closed first. Uninstall in Settings > Apps - the user's data
; (%APPDATA%\Soundboard: pages, own sounds) only on request.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef AppDir
  #define AppDir "..\build\Soundboard"
#endif
#ifndef OutputDir
  #define OutputDir "..\dist"
#endif
#ifndef Images
  #define Images "..\build\images"
#endif
#ifndef IconFile
  #define IconFile "..\..\desktop\icon.ico"
#endif

[Setup]
; Never change the AppId: Windows knows the installation by it (updates, uninstall).
AppId={{3F8C2D41-7B6A-4E59-9C1D-5A2E8B7F0C34}
AppName=Soundboard
AppVersion={#AppVersion}
AppVerName=Soundboard {#AppVersion}
AppPublisher=Tizian Senger
VersionInfoVersion={#AppVersion}
VersionInfoProductName=Soundboard
VersionInfoDescription=Soundboard Setup
; For the user only - no admin rights; {autopf} is then %LOCALAPPDATA%\Programs.
PrivilegesRequired=lowest
DefaultDirName={autopf}\Soundboard
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
UsePreviousTasks=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=Soundboard-Setup-{#AppVersion}
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Soundboard.exe
UninstallDisplayName=Soundboard
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
WizardImageFile={#Images}\wizard.bmp,{#Images}\wizard-2x.bmp
WizardSmallImageFile={#Images}\wizard-small.bmp,{#Images}\wizard-small-2x.bmp
ShowLanguageDialog=auto
; Closed by the [Code] below - with its backend.
CloseApplications=no
RestartApplications=no

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
de.StartMenuIcon=Verknüpfung im Startmenü
en.StartMenuIcon=Start menu shortcut
de.Closing=Soundboard wird beendet ...
en.Closing=Closing the Soundboard ...
de.RemoveData=Auch deine Soundboard-Daten löschen (Seiten, Bilder, eigene Sounds)?%n%n%1%n%n"Nein" behält sie für eine spätere Installation.
en.RemoveData=Also delete your Soundboard data (pages, pictures, own sounds)?%n%n%1%n%n"No" keeps them for a later installation.
de.WelcomeExtra=Deine Seiten und eigenen Sounds einer früheren Installation bleiben erhalten.
en.WelcomeExtra=Pages and own sounds of an earlier installation are kept.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "startmenuicon"; Description: "{cm:StartMenuIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; The previous version's program files - only this version's are left (the user's data is elsewhere).
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

[Files]
; The sound library (WAV, MP3 ...) hardly shrinks - stored as it is, the rest compressed.
Source: "{#AppDir}\*"; DestDir: "{app}"; Excludes: "\resources\library\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#AppDir}\resources\library\*"; DestDir: "{app}\resources\library"; Flags: ignoreversion recursesubdirs createallsubdirs nocompression

[Icons]
Name: "{userprograms}\Soundboard"; Filename: "{app}\Soundboard.exe"; Tasks: startmenuicon
Name: "{userdesktop}\Soundboard"; Filename: "{app}\Soundboard.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Soundboard.exe"; Description: "{cm:LaunchProgram,Soundboard}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
{ Ends every Soundboard running from Folder (window and backend): asks them to close, waits up to 10 seconds, then ends
  the rest. }
procedure CloseSoundboard(Folder: String);
var
  Script: String;
  Code: Integer;
begin
  Script :=
    '$f = ''' + Folder + ''';' +
    '$p = @(Get-Process Soundboard, soundboard-backend -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($f, [StringComparison]::OrdinalIgnoreCase) });' +
    'if (-not $p.Count) { exit 0 };' +
    'foreach ($x in $p) { if ($x.MainWindowHandle -ne 0) { $null = $x.CloseMainWindow() } };' +
    '$until = (Get-Date).AddSeconds(10);' +
    'while ((Get-Date) -lt $until -and @($p | Where-Object { -not $_.HasExited }).Count) { Start-Sleep -Milliseconds 300; $p | ForEach-Object { $_.Refresh() } };' +
    '$p | Where-Object { -not $_.HasExited } | Stop-Process -Force -ErrorAction SilentlyContinue;' +
    'Start-Sleep -Milliseconds 500';
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
    '-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "' + Script + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  WizardForm.StatusLabel.Caption := CustomMessage('Closing');
  CloseSoundboard(ExpandConstant('{app}'));
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  CloseSoundboard(ExpandConstant('{app}'));
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    Data := ExpandConstant('{userappdata}\Soundboard');
    if (not UninstallSilent) and DirExists(Data)
      and (MsgBox(FmtMessage(CustomMessage('RemoveData'), [Data]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES) then
      DelTree(Data, True, True, True);
  end;
end;

procedure InitializeWizard;
begin
  WizardForm.WelcomeLabel2.Caption := WizardForm.WelcomeLabel2.Caption + #13#10#13#10 + CustomMessage('WelcomeExtra');
end;
