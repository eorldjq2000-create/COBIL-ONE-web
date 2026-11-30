import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const installerDir = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
  '..',
);

test('Windows installer includes 4-language consent, 4-box license gate, icon, obfuscation, and <=200-line files', () => {
  const issContent = fs.readFileSync(path.join(installerDir, 'cobil-one.iss'), 'utf8');
  const msgContent = fs.readFileSync(path.join(installerDir, 'installer-messages.iss'), 'utf8');
  const codeContent = fs.readFileSync(path.join(installerDir, 'wizard-code.iss'), 'utf8');
  const licContent = fs.readFileSync(path.join(installerDir, 'wizard-license.iss'), 'utf8');
  const psContent = fs.readFileSync(path.join(installerDir, 'build-windows-installer.ps1'), 'utf8');
  const obfContent = fs.readFileSync(path.join(installerDir, 'obfuscate-stage.mjs'), 'utf8');

  assert.match(issContent, /SetupIconFile=.*cobil-one\.ico/);
  assert.match(issContent, /WizardSmallImageFile=.*wizard-small\.bmp/);
  assert.match(issContent, /UninstallDisplayIcon=.*cobil-one\.ico/);
  assert.match(issContent, /\{autodesktop\}\\코빌원 \(COBIL-ONE\).*IconFilename: "\{app\}\\ops\\local-installer\\cobil-one\.ico"/);
  assert.match(issContent, /ShowLanguageDialog=yes/);
  assert.match(issContent, /Name:\s*"chinese"/);
  assert.match(issContent, /--env-target=/);
  assert.equal(issContent.includes('--env-file='), false);
  assert.equal(issContent.includes('PrivilegesRequiredOverridesAllowed=dialog'), false);

  assert.match(msgContent, /\[CustomMessages\]/);
  assert.match(msgContent, /chinese\.ConsentTitle=/);
  assert.match(msgContent, /korean\.LicPageTitle=/);
  assert.equal(msgContent.includes('CB3Y'), false);
  assert.equal(msgContent.includes('O, I, 0, 1') || msgContent.includes('O/I/0/1'), false);

  assert.match(codeContent, /ConsentPage/);
  assert.match(codeContent, /CbAll/);
  assert.match(codeContent, /CbTerms/);
  assert.match(codeContent, /CbPrivacy/);
  assert.match(codeContent, /CbBackup/);
  assert.match(codeContent, /LicSeg:\s*array\[0\.\.3\] of TNewEdit/);
  assert.match(codeContent, /NextButtonClick/);

  assert.match(licContent, /IsValidLicenseCodeFormat/);
  assert.match(licContent, /Code\[5\]\s*<>\s*'-'/);
  assert.match(licContent, /MaxLength\s*:=\s*64/);
  assert.equal(licContent.includes('CB3Y-'), false);
  assert.match(licContent, /\/api\/v1\/license\/check-code/);

  assert.match(psContent, /\$RuntimeEntries\s*=\s*@\('server\.js',\s*'package\.json',\s*'\.next',\s*'node_modules'\)/);
  assert.match(psContent, /obfuscate-stage\.mjs/);
  assert.match(psContent, /wizard-small\.bmp/);
  assert.match(psContent, /wizard-license\.iss/);
  assert.match(psContent, /\*\.map/);

  assert.match(obfContent, /injectIntermittentNotices/);
  assert.match(obfContent, /Do NOT reverse-engineer/);
  assert.match(obfContent, /--env-target=/);

  assert.match(issContent, /AppSupportURL=https:\/\/cobil\.kr\/ko\/contact/);
  assert.match(issContent, /DefaultDirName=\{autopf\}\\COBIL-ONE/);
  assert.match(codeContent, /#include "wizard-dir\.iss"/);
  assert.match(codeContent, /CreateCommonDirUI\(\);/);
  assert.match(codeContent, /\(CurPageID = wpSelectDir\) and not ConfirmInstallDir\(\)/);
  assert.match(psContent, /wizard-dir\.iss/);
  assert.match(psContent, /-Filter 'COBIL-ONE_\*\.html'/);
  for (const lang of ['korean', 'english', 'japanese', 'chinese']) {
    for (const key of ['CbCommonDir', 'DirCommonNote', 'DirPersonalWarn']) assert.match(msgContent, new RegExp(`^${lang}\\.${key}=`, 'm'));
  }
  assert.ok(msgContent.includes('korean.CbCommonDir=공용 폴더에 설치합니다(권장)'));
  const dirContent = fs.readFileSync(path.join(installerDir, 'wizard-dir.iss'), 'utf8');
  assert.match(dirContent, /CbCommonDir\.Checked := \(WizardForm\.PrevAppDir = ''\)/);
  assert.match(dirContent, /if WizardSilent then Exit;/);
  assert.match(dirContent, /GetEnv\('OneDrive'\)/);
  assert.match(dirContent, /MB_DEFBUTTON2/);

  const icoRaw = fs.readFileSync(path.join(installerDir, 'cobil-one.ico'));
  assert.ok(icoRaw.length > 1000);
  assert.deepEqual([...icoRaw.subarray(0, 4)], [0x00, 0x00, 0x01, 0x00]);
  const bmpRaw = fs.readFileSync(path.join(installerDir, 'wizard-small.bmp'));
  assert.equal(String.fromCharCode(bmpRaw[0], bmpRaw[1]), 'BM');

  const legalChecks = [
    ['legal/terms_ko.txt', ['25만 원', 'XXXX-XXXX-XXXX-XXXX', '48시간', '환불이 불가', '역공학', 'codingbuilder@cobil.kr']],
    ['legal/privacy_ko.txt', ['로컬', '기기 식별자', 'codingbuilder@cobil.kr']],
    ['legal/backup_notice_ko.txt', ['백업', '환불', '로컬']],
    ['ChineseSimplified.isl', ['[LangOptions]', '中文 (简体)', '[Messages]']],
  ];
  for (const [relPath, markers] of legalChecks) {
    const raw = fs.readFileSync(path.join(installerDir, relPath));
    assert.equal(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, false, `${relPath} must not have UTF-8 BOM in repo`);
    const text = raw.toString('utf8');
    for (const marker of markers) assert.ok(text.includes(marker), `${relPath} missing: ${marker}`);
    if (relPath.startsWith('legal/')) {
      assert.equal(text.includes('14일 무료'), false);
      assert.equal(text.includes('CB3Y-'), false);
    }
  }

  for (const codeFile of ['envBootstrap.mjs', 'launcher.mjs', 'updater.mjs', 'obfuscate-stage.mjs', 'build-windows-installer.ps1', 'cobil-one.iss', 'installer-messages.iss', 'wizard-code.iss', 'wizard-license.iss', 'wizard-dir.iss', '__tests__/localInstaller.test.mjs', '__tests__/installerPackaging.test.mjs']) {
    const lineCount = fs.readFileSync(path.join(installerDir, codeFile), 'utf8').split(/\r?\n/).length;
    assert.ok(lineCount <= 200, `${codeFile} must be <= 200 lines (got ${lineCount})`);
  }
});

test('install guide HTML is the only COBIL-ONE_*.html in docs/manual and lists SmartScreen, Drive, common folder, homepage-only contact', () => {
  const manualDir = path.resolve(installerDir, '..', '..', 'docs', 'manual');
  const guideName = 'COBIL-ONE_설치안내_v1.0.html';
  const htmlFiles = fs.readdirSync(manualDir).filter((f) => f.startsWith('COBIL-ONE_') && f.endsWith('.html'));
  assert.deepEqual(htmlFiles, [guideName]);
  const raw = fs.readFileSync(path.join(manualDir, guideName));
  assert.equal(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, false, 'install guide must not have UTF-8 BOM');
  const text = raw.toString('utf8');
  for (const marker of ['Windows의 PC 보호', '추가 정보', '실행', '바이러스 검사를 할 수 없습니다', '무시하고 다운로드', '공용 폴더에 설치합니다(권장)', 'OneDrive', '로컬 자동 백업 설정', 'USB 외장하드', '사내 NAS', '나중에', 'https://cobil.kr/ko/contact']) {
    assert.ok(text.includes(marker), `install guide missing: ${marker}`);
  }
  assert.deepEqual([...new Set(text.match(/https:\/\/[^\s"'<>]+/g) ?? [])], ['https://cobil.kr/ko/contact']);
  assert.deepEqual(text.match(/href="[^"]*"/g) ?? [], ['href="https://cobil.kr/ko/contact"']);
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, 'install guide must not list an email contact');
  assert.equal(/0\d{1,2}-\d{3,4}-\d{4}/.test(text), false, 'install guide must not list a phone contact');
  assert.equal(/<script/i.test(text), false, 'install guide must not contain scripts');
});
