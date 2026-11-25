function CleanAlphaNum(const S: String): String;
var
  U: String;
  I: Integer;
begin
  Result := ''; U := Uppercase(S);
  for I := 1 to Length(U) do
    if ((U[I] >= 'A') and (U[I] <= 'Z')) or ((U[I] >= '0') and (U[I] <= '9')) then
      Result := Result + U[I];
end;

function AssembleLicenseCode(): String;
begin
  Result := Uppercase(Trim(LicSeg[0].Text)) + '-' + Uppercase(Trim(LicSeg[1].Text)) + '-' +
            Uppercase(Trim(LicSeg[2].Text)) + '-' + Uppercase(Trim(LicSeg[3].Text));
end;

function IsValidLicenseCodeFormat(const Raw: String): Boolean;
var
  Code, Allowed: String;
  I: Integer;
begin
  Result := False; Code := Uppercase(Trim(Raw));
  if (Length(Code) <> 19) or (Code[5] <> '-') or (Code[10] <> '-') or (Code[15] <> '-') then Exit;
  Allowed := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  for I := 1 to 19 do
  begin
    if (I = 5) or (I = 10) or (I = 15) then Continue;
    if Pos(Code[I], Allowed) = 0 then Exit;
  end;
  Result := True;
end;

function VerifyLicenseCodeOnline(const Code: String): Boolean;
var
  WinHttp: Variant;
  RespText: String;
begin
  Result := False;
  try
    WinHttp := CreateOleObject('WinHttp.WinHttpRequest.5.1');
    WinHttp.SetTimeouts(5000, 5000, 8000, 8000);
    WinHttp.Open('POST', '{#LicenseServerUrl}/api/v1/license/check-code', False);
    WinHttp.SetRequestHeader('Content-Type', 'application/json');
    WinHttp.Send('{"code":"' + Code + '"}');
    RespText := WinHttp.ResponseText;
    Result := (WinHttp.Status = 200) and (Pos('"valid":true', RespText) > 0);
  except
    Result := False;
  end;
end;

procedure OnLicenseSegChange(Sender: TObject);
var
  I, Idx, StartIdx, PosChar, FocusIdx: Integer;
  Clean, SegText: String;
begin
  if IsSyncingLicense then Exit;
  Idx := -1;
  for I := 0 to 3 do if Sender = LicSeg[I] then Idx := I;
  if Idx < 0 then Exit;
  IsSyncingLicense := True;
  try
    Clean := CleanAlphaNum(LicSeg[Idx].Text);
    if Length(Clean) > 4 then
    begin
      StartIdx := Idx;
      if Length(Clean) >= 16 then
      begin
        if Length(Clean) > 16 then Clean := Copy(Clean, Length(Clean) - 15, 16);
        StartIdx := 0;
      end;
      PosChar := 1; FocusIdx := StartIdx;
      for I := StartIdx to 3 do
      begin
        SegText := Copy(Clean, PosChar, 4);
        if SegText <> '' then begin LicSeg[I].Text := SegText; FocusIdx := I; end;
        PosChar := PosChar + 4;
      end;
      if WizardForm.Visible then
      begin
        WizardForm.ActiveControl := LicSeg[FocusIdx];
        LicSeg[FocusIdx].SelStart := Length(LicSeg[FocusIdx].Text);
      end;
    end else begin
      if LicSeg[Idx].Text <> Clean then begin LicSeg[Idx].Text := Clean; LicSeg[Idx].SelStart := Length(Clean); end;
      if (Length(Clean) = 4) and (Idx < 3) and WizardForm.Visible and (WizardForm.ActiveControl = LicSeg[Idx]) then
        WizardForm.ActiveControl := LicSeg[Idx + 1];
    end;
    UpdateConsentNextButton();
  finally
    IsSyncingLicense := False;
  end;
end;

procedure CreateLicensePageUI();
var
  DashW, SegW, I: Integer;
begin
  LicensePage := CreateCustomPage(ConsentPage.ID, ExpandConstant('{cm:LicPageTitle}'), ExpandConstant('{cm:LicPageSub}'));
  LblLicense := TNewStaticText.Create(LicensePage); LblLicense.Parent := LicensePage.Surface;
  LblLicense.Left := 0; LblLicense.Top := ScaleY(8); LblLicense.Width := LicensePage.SurfaceWidth;
  LblLicense.Font.Style := [fsBold]; LblLicense.Caption := ExpandConstant('{cm:LicInputLabel}');
  DashW := ScaleX(14); SegW := (LicensePage.SurfaceWidth - (DashW * 3)) div 4;
  for I := 0 to 3 do
  begin
    LicSeg[I] := TNewEdit.Create(LicensePage); LicSeg[I].Parent := LicensePage.Surface;
    LicSeg[I].Left := I * (SegW + DashW); LicSeg[I].Top := ScaleY(32); LicSeg[I].Width := SegW; LicSeg[I].Height := ScaleY(26);
    LicSeg[I].MaxLength := 64; LicSeg[I].CharCase := ecUpperCase; LicSeg[I].Font.Size := 11; LicSeg[I].OnChange := @OnLicenseSegChange;
    if I < 3 then begin
      LicDash[I] := TLabel.Create(LicensePage); LicDash[I].Parent := LicensePage.Surface;
      LicDash[I].Left := I * (SegW + DashW) + SegW; LicDash[I].Top := ScaleY(36); LicDash[I].Width := DashW;
      LicDash[I].Alignment := taCenter; LicDash[I].Font.Style := [fsBold]; LicDash[I].Caption := '-';
    end;
  end;
  LblLicenseHint := TLabel.Create(LicensePage); LblLicenseHint.Parent := LicensePage.Surface;
  LblLicenseHint.Left := 0; LblLicenseHint.Top := ScaleY(68); LblLicenseHint.Width := LicensePage.SurfaceWidth;
  LblLicenseHint.Height := ScaleY(56); LblLicenseHint.WordWrap := True; LblLicenseHint.AutoSize := False;
  LblLicenseHint.Caption := ExpandConstant('{cm:LicHint}');
end;
