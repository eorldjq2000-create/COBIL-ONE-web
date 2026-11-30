[Code]
var
  ConsentPage, LicensePage: TWizardPage;
  BtnTerms, BtnPrivacy, BtnBackup: TNewButton;
  DocMemo: TNewMemo;
  CbAll, CbTerms, CbPrivacy, CbBackup: TNewCheckBox;
  LblLicense: TNewStaticText;
  LblLicenseHint: TLabel;
  LicSeg: array[0..3] of TNewEdit;
  LicDash: array[0..2] of TLabel;
  TermsText, PrivacyText, BackupText: String;
  IsSyncingCheckboxes, IsSyncingLicense: Boolean;

function LoadLegalText(const FileName: String): String;
var
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := '';
  ExtractTemporaryFile(FileName);
  if LoadStringsFromFile(ExpandConstant('{tmp}\' + FileName), Lines) then
    for I := 0 to GetArrayLength(Lines) - 1 do
    begin
      if I > 0 then Result := Result + #13#10;
      Result := Result + Lines[I];
    end;
end;

procedure UpdateConsentNextButton();
begin
  if WizardForm.CurPageID = ConsentPage.ID then
    WizardForm.NextButton.Enabled := CbTerms.Checked and CbPrivacy.Checked and CbBackup.Checked
  else if WizardForm.CurPageID = LicensePage.ID then
    WizardForm.NextButton.Enabled := (Length(Trim(LicSeg[0].Text)) = 4) and (Length(Trim(LicSeg[1].Text)) = 4) and
      (Length(Trim(LicSeg[2].Text)) = 4) and (Length(Trim(LicSeg[3].Text)) = 4);
end;

#include "wizard-license.iss"
#include "wizard-dir.iss"

procedure OnDocTabClick(Sender: TObject);
begin
  if Sender = BtnTerms then DocMemo.Text := TermsText
  else if Sender = BtnPrivacy then DocMemo.Text := PrivacyText
  else if Sender = BtnBackup then DocMemo.Text := BackupText;
end;

procedure OnConsentAllClick(Sender: TObject);
var
  Target: Boolean;
begin
  if IsSyncingCheckboxes then Exit;
  IsSyncingCheckboxes := True;
  try
    Target := CbAll.Checked; CbTerms.Checked := Target; CbPrivacy.Checked := Target; CbBackup.Checked := Target;
    UpdateConsentNextButton();
  finally
    IsSyncingCheckboxes := False;
  end;
end;

procedure OnConsentItemClick(Sender: TObject);
begin
  if IsSyncingCheckboxes then Exit;
  IsSyncingCheckboxes := True;
  try
    CbAll.Checked := CbTerms.Checked and CbPrivacy.Checked and CbBackup.Checked;
    UpdateConsentNextButton();
  finally
    IsSyncingCheckboxes := False;
  end;
end;

function MakeButton(Page: TWizardPage; L, T, W, H: Integer; Cap: String): TNewButton;
begin
  Result := TNewButton.Create(Page); Result.Parent := Page.Surface;
  Result.Left := L; Result.Top := T; Result.Width := W; Result.Height := H;
  Result.Caption := Cap; Result.OnClick := @OnDocTabClick;
end;

function MakeCheck(Page: TWizardPage; L, T, W, H: Integer; Cap: String; OnClick: TNotifyEvent): TNewCheckBox;
begin
  Result := TNewCheckBox.Create(Page); Result.Parent := Page.Surface;
  Result.Left := L; Result.Top := T; Result.Width := W; Result.Height := H;
  Result.Caption := Cap; Result.OnClick := OnClick;
end;

procedure InitializeWizard();
var
  SurfaceW, BtnW: Integer;
begin
  TermsText := LoadLegalText('terms_ko.txt');
  PrivacyText := LoadLegalText('privacy_ko.txt');
  BackupText := LoadLegalText('backup_notice_ko.txt');
  ConsentPage := CreateCustomPage(wpWelcome, ExpandConstant('{cm:ConsentTitle}'), ExpandConstant('{cm:ConsentSubtitle}'));
  SurfaceW := ConsentPage.SurfaceWidth; BtnW := (SurfaceW - ScaleX(12)) div 3;
  BtnTerms := MakeButton(ConsentPage, 0, 0, BtnW, ScaleY(26), ExpandConstant('{cm:BtnTerms}'));
  BtnPrivacy := MakeButton(ConsentPage, BtnW + ScaleX(6), 0, BtnW, ScaleY(26), ExpandConstant('{cm:BtnPrivacy}'));
  BtnBackup := MakeButton(ConsentPage, (BtnW + ScaleX(6)) * 2, 0, BtnW, ScaleY(26), ExpandConstant('{cm:BtnBackup}'));
  DocMemo := TNewMemo.Create(ConsentPage); DocMemo.Parent := ConsentPage.Surface;
  DocMemo.Left := 0; DocMemo.Top := ScaleY(32); DocMemo.Width := SurfaceW; DocMemo.Height := ScaleY(108);
  DocMemo.ReadOnly := True; DocMemo.ScrollBars := ssVertical; DocMemo.Text := TermsText;
  CbAll := MakeCheck(ConsentPage, 0, ScaleY(146), SurfaceW, ScaleY(18), ExpandConstant('{cm:CbAll}'), @OnConsentAllClick);
  CbAll.Font.Style := [fsBold];
  CbTerms := MakeCheck(ConsentPage, ScaleX(12), ScaleY(168), SurfaceW - ScaleX(12), ScaleY(18), ExpandConstant('{cm:CbTerms}'), @OnConsentItemClick);
  CbPrivacy := MakeCheck(ConsentPage, ScaleX(12), ScaleY(190), SurfaceW - ScaleX(12), ScaleY(18), ExpandConstant('{cm:CbPrivacy}'), @OnConsentItemClick);
  CbBackup := MakeCheck(ConsentPage, ScaleX(12), ScaleY(212), SurfaceW - ScaleX(12), ScaleY(18), ExpandConstant('{cm:CbBackup}'), @OnConsentItemClick);
  CreateLicensePageUI();
  CreateCommonDirUI();
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = ConsentPage.ID) or (CurPageID = LicensePage.ID) then UpdateConsentNextButton();
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Code: String;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and not ConfirmInstallDir() then
  begin
    Result := False; Exit;
  end;
  if (CurPageID = LicensePage.ID) and not WizardSilent then
  begin
    Code := AssembleLicenseCode();
    if not IsValidLicenseCodeFormat(Code) then
    begin
      MsgBox(ExpandConstant('{cm:LicFormatErr}'), mbError, MB_OK); Result := False; Exit;
    end;
    #if RequireOnlineLicenseCheck
    if not VerifyLicenseCodeOnline(Code) then
    begin
      MsgBox(ExpandConstant('{cm:LicOnlineErr}'), mbError, MB_OK); Result := False; Exit;
    end;
    #endif
  end;
end;

procedure StopRunningCobilProcesses(const AppDir: String);
var
  Rc: Integer;
  PgCtl, PgData, PsCmd: String;
begin
  Exec('taskkill.exe', '/F /IM COBIL-ONE.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec('taskkill.exe', '/F /IM llama-server.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  PgCtl := AddBackslash(AppDir) + 'runtime\pgsql\bin\pg_ctl.exe';
  PgData := AddBackslash(AppDir) + 'data\pgdata';
  if FileExists(PgCtl) and DirExists(PgData) then
    Exec(PgCtl, '-D "' + PgData + '" -m fast stop', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  PsCmd := '-NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq ''node.exe'' -or $_.Name -eq ''msedgewebview2.exe'') -and ($_.ExecutablePath -like ''' + AppDir + '*'' -or $_.CommandLine -like ''*' + AppDir + '*'') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"';
  Exec('powershell.exe', PsCmd, '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Sleep(600);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningCobilProcesses(ExpandConstant('{app}'));
  Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  StopRunningCobilProcesses(ExpandConstant('{app}'));
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  AppDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    AppDir := ExpandConstant('{app}');
    DelTree(AddBackslash(AppDir) + 'logs', True, True, True);
    DelTree(AddBackslash(AppDir) + 'data\webview2', True, True, True);
    if MsgBox(ExpandConstant('{cm:UninstallDeleteDataPrompt}'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
    begin
      DelTree(AddBackslash(AppDir) + 'data', True, True, True);
      RemoveDir(AppDir);
    end;
  end;
end;
