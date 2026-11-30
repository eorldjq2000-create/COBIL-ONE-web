var
  CbCommonDir: TNewCheckBox;
  LblDirNote: TNewStaticText;

function CommonInstallDir(): String;
begin
  Result := ExpandConstant('{autopf}\COBIL-ONE');
end;

function PathUnder(const Path, Root: String): Boolean;
var
  P, R: String;
begin
  Result := False;
  if Trim(Root) = '' then Exit;
  P := AddBackslash(Lowercase(Trim(Path)));
  R := AddBackslash(Lowercase(RemoveBackslash(Trim(Root))));
  Result := Copy(P, 1, Length(R)) = R;
end;

function IsPersonalInstallPath(const Path: String): Boolean;
var
  Profile, UsersRoot: String;
begin
  Profile := GetEnv('USERPROFILE');
  UsersRoot := '';
  if Trim(Profile) <> '' then UsersRoot := ExtractFilePath(RemoveBackslash(Profile));
  Result := PathUnder(Path, Profile) or
    PathUnder(Path, GetEnv('OneDrive')) or PathUnder(Path, GetEnv('OneDriveCommercial')) or
    PathUnder(Path, GetEnv('OneDriveConsumer')) or
    PathUnder(Path, ExpandConstant('{userdesktop}')) or PathUnder(Path, ExpandConstant('{userdocs}')) or
    (Pos('\onedrive', Lowercase(Path)) > 0) or
    (PathUnder(Path, UsersRoot) and not PathUnder(Path, GetEnv('PUBLIC')));
end;

procedure ApplyCommonDirChoice();
begin
  WizardForm.DirEdit.Enabled := not CbCommonDir.Checked;
  WizardForm.DirBrowseButton.Enabled := not CbCommonDir.Checked;
end;

procedure OnCommonDirClick(Sender: TObject);
begin
  if CbCommonDir.Checked then WizardForm.DirEdit.Text := CommonInstallDir();
  ApplyCommonDirChoice();
end;

procedure CreateCommonDirUI();
var
  Prev: String;
begin
  CbCommonDir := TNewCheckBox.Create(WizardForm);
  CbCommonDir.Parent := WizardForm.SelectDirPage;
  CbCommonDir.Left := WizardForm.DirEdit.Left;
  CbCommonDir.Top := WizardForm.DirEdit.Top + WizardForm.DirEdit.Height + ScaleY(10);
  CbCommonDir.Width := WizardForm.SelectDirPage.Width - WizardForm.DirEdit.Left;
  CbCommonDir.Height := ScaleY(18);
  CbCommonDir.Caption := ExpandConstant('{cm:CbCommonDir}');
  Prev := WizardForm.PrevAppDir;
  CbCommonDir.Checked := (WizardForm.PrevAppDir = '') or (CompareText(RemoveBackslash(Prev), CommonInstallDir()) = 0);
  CbCommonDir.OnClick := @OnCommonDirClick;
  LblDirNote := TNewStaticText.Create(WizardForm);
  LblDirNote.Parent := WizardForm.SelectDirPage;
  LblDirNote.Left := CbCommonDir.Left;
  LblDirNote.Top := CbCommonDir.Top + CbCommonDir.Height + ScaleY(6);
  LblDirNote.AutoSize := False;
  LblDirNote.WordWrap := True;
  LblDirNote.Width := CbCommonDir.Width;
  LblDirNote.Height := ScaleY(52);
  LblDirNote.Caption := ExpandConstant('{cm:DirCommonNote}');
  ApplyCommonDirChoice();
end;

function ConfirmInstallDir(): Boolean;
begin
  Result := True;
  if WizardSilent then Exit;
  if IsPersonalInstallPath(WizardDirValue) then
    Result := MsgBox(ExpandConstant('{cm:DirPersonalWarn}'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
end;
