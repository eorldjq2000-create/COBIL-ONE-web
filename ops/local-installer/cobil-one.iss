; COBIL-ONE Windows On-Premise Installer Script (Inno Setup 6)
#define MyAppName "COBIL-ONE"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "COBIL"
#define MyAppURL "https://cobil.kr"
#ifndef StageDir
  #define StageDir "..\..\dist\local-installer-stage"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\dist\installer"
#endif
#ifndef RequireOnlineLicenseCheck
  #define RequireOnlineLicenseCheck 0
#endif
#ifndef LicenseServerUrl
  #define LicenseServerUrl "https://license.cobil.kr"
#endif

[Setup]
AppId={{B7A4D810-4D6B-4C7A-9B01-7D5E8E2F1A35}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL=https://cobil.kr/ko/contact
DefaultDirName={autopf}\COBIL-ONE
DefaultGroupName=COBIL-ONE
DisableProgramGroupPage=yes
DisableDirPage=no
OutputDir={#OutputDir}
OutputBaseFilename=COBIL-ONE-Setup-v{#MyAppVersion}
SetupIconFile={#StageDir}\ops\local-installer\cobil-one.ico
WizardSmallImageFile={#StageDir}\ops\local-installer\wizard-small.bmp
UninstallDisplayIcon={app}\ops\local-installer\cobil-one.ico
UninstallDisplayName=코빌원 (COBIL-ONE)
Compression=lzma2/fast
SolidCompression=no
WizardStyle=modern
PrivilegesRequired=admin
ShowLanguageDialog=yes
LanguageDetectionMethod=uilanguage
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "japanese"; MessagesFile: "compiler:Languages\Japanese.isl"
Name: "chinese"; MessagesFile: "compiler:Default.isl,{#StageDir}\ops\local-installer\ChineseSimplified.isl"

#include "installer-messages.iss"

[Tasks]
Name: "desktopicon"; Description: "{cm:TaskDesktopIcon}"; GroupDescription: "{cm:TaskGroupExtra}"
Name: "autostart"; Description: "{cm:TaskAutoStart}"; GroupDescription: "{cm:TaskGroupExtra}"
Name: "firewallrule"; Description: "{cm:TaskFirewallRule}"; GroupDescription: "{cm:TaskGroupNetwork}"

[Dirs]
Name: "{app}\data"; Permissions: users-modify
Name: "{app}\logs"; Permissions: users-modify

[Files]
Source: "{#StageDir}\ops\local-installer\legal\terms_ko.txt"; Flags: dontcopy
Source: "{#StageDir}\ops\local-installer\legal\privacy_ko.txt"; Flags: dontcopy
Source: "{#StageDir}\ops\local-installer\legal\backup_notice_ko.txt"; Flags: dontcopy
Source: "{#StageDir}\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\app\*"; DestDir: "{app}\app"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\db\migrations\*"; DestDir: "{app}\db\migrations"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\ops\local-installer\*"; DestDir: "{app}\ops\local-installer"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\ops\local-installer\legal\*.txt"; DestDir: "{app}\docs\legal"; Flags: ignoreversion
Source: "{#StageDir}\COBIL-ONE.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\*.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\docs\COBIL-ONE_고객안내매뉴얼_v1.0.pdf"; DestDir: "{app}\docs"; Flags: ignoreversion

[Icons]
Name: "{group}\코빌원 (COBIL-ONE)"; Filename: "{app}\COBIL-ONE.exe"; WorkingDir: "{app}"; IconFilename: "{app}\ops\local-installer\cobil-one.ico"
Name: "{group}\COBIL-ONE 웹 열기"; Filename: "http://127.0.0.1:3000"; IconFilename: "{app}\ops\local-installer\cobil-one.ico"
Name: "{group}\COBIL-ONE 고객안내매뉴얼 (PDF)"; Filename: "{app}\docs\COBIL-ONE_고객안내매뉴얼_v1.0.pdf"
Name: "{group}\COBIL-ONE 약관 및 개인정보 문서 폴더"; Filename: "{app}\docs\legal"
Name: "{group}\COBIL-ONE 제거"; Filename: "{uninstallexe}"
Name: "{autodesktop}\코빌원 (COBIL-ONE)"; Filename: "{app}\COBIL-ONE.exe"; WorkingDir: "{app}"; IconFilename: "{app}\ops\local-installer\cobil-one.ico"; Tasks: desktopicon
Name: "{commonstartup}\코빌원 (COBIL-ONE) 백그라운드 서버"; Filename: "{app}\COBIL-ONE.exe"; Parameters: "--background"; WorkingDir: "{app}"; IconFilename: "{app}\ops\local-installer\cobil-one.ico"; Tasks: autostart

[Run]
Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\ops\local-installer\launcher.mjs"" --base-dir=""{app}"" --env-target=""{app}\data\.env.local"" --init-only"; StatusMsg: "{cm:RunInitMsg}"; Flags: runhidden waituntilterminated
Filename: "attrib.exe"; Parameters: "+h ""{app}\data\.env.local"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""COBIL-ONE Local Server (TCP 3000)"" dir=in action=allow protocol=TCP localport=3000"; Tasks: firewallrule; StatusMsg: "{cm:RunFirewallMsg}"; Flags: runhidden waituntilterminated
Filename: "{app}\COBIL-ONE.exe"; Description: "코빌원 (COBIL-ONE) 지금 실행"; Flags: postinstall nowait skipifsilent
Filename: "{app}\docs\COBIL-ONE_고객안내매뉴얼_v1.0.pdf"; Description: "{cm:RunManualDesc}"; Flags: postinstall shellexec skipifsilent unchecked

[UninstallRun]
Filename: "{app}\runtime\pgsql\bin\pg_ctl.exe"; Parameters: "-D ""{app}\data\pgdata"" -m fast stop"; Flags: runhidden; RunOnceId: "StopCobilPg"
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""COBIL-ONE Local Server (TCP 3000)"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveCobilFirewallRule"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\logs"
Type: filesandordirs; Name: "{app}\data\webview2"
Type: dirifempty; Name: "{app}"

#include "wizard-code.iss"
