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

  for (const codeFile of ['envBootstrap.mjs', 'launcher.mjs', 'updater.mjs', 'obfuscate-stage.mjs', 'build-windows-installer.ps1', 'cobil-one.iss', 'installer-messages.iss', 'wizard-code.iss', 'wizard-license.iss', '__tests__/localInstaller.test.mjs', '__tests__/installerPackaging.test.mjs']) {
    const lineCount = fs.readFileSync(path.join(installerDir, codeFile), 'utf8').split(/\r?\n/).length;
    assert.ok(lineCount <= 200, `${codeFile} must be <= 200 lines (got ${lineCount})`);
  }
});
