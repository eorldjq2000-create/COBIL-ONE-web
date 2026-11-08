import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { evaluateClientSecretGuard, stripStringLiterals } from './client-secret-guard.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scriptPath = path.join(__dirname, 'client-secret-guard.mjs');

test('client-secret-guard unit and broken input tests', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-guard-test-'));
  const tempSrc = path.join(tempDir, 'src');
  const tempComponents = path.join(tempSrc, 'components');
  fs.mkdirSync(tempComponents, { recursive: true });

  const allowlistPath = path.join(tempDir, 'allowlist.json');
  fs.writeFileSync(allowlistPath, JSON.stringify([
    'NEXT_PUBLIC_SITE_URL',
    'NEXT_PUBLIC_PORTONE_STORE_ID',
  ]));

  await t.test('stripStringLiterals removes literal strings while preserving identifiers and template expressions', () => {
    const raw1 = "console.log('Secret key in text', myToken);";
    assert.strictEqual(stripStringLiterals(raw1), "console.log('', myToken);");

    const raw2 = "console.log('[Security] RRN filter active');";
    assert.strictEqual(stripStringLiterals(raw2), "console.log('');");

    const raw3 = 'console.log(`Bearer ${accessToken}`);';
    const stripped3 = stripStringLiterals(raw3);
    assert.ok(stripped3.includes('accessToken'));
  });

  await t.test('Rule 1 위반: use client 파일에서 비-NEXT_PUBLIC_ 환경변수(process.env.DATABASE_URL) 읽으면 실패', () => {
    const file = path.join(tempComponents, 'DatabaseView.tsx');
    try {
      fs.writeFileSync(file, "'use client';\nconst db = process.env.DATABASE_URL;\n");
      const res = evaluateClientSecretGuard({ srcDir: tempSrc, allowlistPath });
      assert.strictEqual(res.passed, false);
      assert.ok(res.violations.some((v) => v.rule === 1 && v.message.includes('process.env.DATABASE_URL')));
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  await t.test('Rule 2 위반 (A): 허용 목록에 없는 NEXT_PUBLIC_ 변수 접근 시 실패', () => {
    const file = path.join(tempComponents, 'UnknownEnv.tsx');
    try {
      fs.writeFileSync(file, "'use client';\nconst val = process.env.NEXT_PUBLIC_UNKNOWN_FEATURE;\n");
      const res = evaluateClientSecretGuard({ srcDir: tempSrc, allowlistPath });
      assert.strictEqual(res.passed, false);
      assert.ok(res.violations.some((v) => v.rule === 2 && v.message.includes('허용 목록에 없는')));
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  await t.test('Rule 2 위반 (B): NEXT_PUBLIC_ 변수명에 SECRET/PASSWORD/TOKEN 등 민감 키워드 포함 시 무조건 실패', () => {
    const file = path.join(tempComponents, 'SecretKey.tsx');
    try {
      fs.writeFileSync(file, "'use client';\nconst s = process.env.NEXT_PUBLIC_ADMIN_SECRET;\n");
      const res = evaluateClientSecretGuard({ srcDir: tempSrc, allowlistPath });
      assert.strictEqual(res.passed, false);
      assert.ok(res.violations.some((v) => v.rule === 2 && v.message.includes('금지된 민감 키워드')));
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  await t.test('Rule 3 위반: 화면 코드 console.log 에 주민번호/계좌/토큰/비밀번호 변수 출력 시 실패', () => {
    const file = path.join(tempComponents, 'LoggingView.tsx');
    try {
      fs.writeFileSync(file, [
        "'use client';",
        "console.log('token:', authToken);",
        "console.log({ rrn: userRrn });",
        "console.log(`Password is ${inputPassword}`);",
        "console.log(bankAccount);",
        "console.log(apiSecret);",
      ].join('\n'));

      const res = evaluateClientSecretGuard({ srcDir: tempSrc, allowlistPath });
      assert.strictEqual(res.passed, false);
      assert.strictEqual(res.violations.filter((v) => v.rule === 3).length, 5);
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  await t.test('정상 케이스: 허용된 NEXT_PUBLIC_, NODE_ENV, 및 단순 고정 문자열 콘솔 로그 통과', () => {
    const file = path.join(tempComponents, 'SafeView.tsx');
    try {
      fs.writeFileSync(file, [
        "'use client';",
        "if (process.env.NODE_ENV === 'production') {}",
        "const url = process.env.NEXT_PUBLIC_SITE_URL;",
        "console.log('[Security] RRN Masking Filter Activated for MANUAL_INSURANCE');",
      ].join('\n'));

      const res = evaluateClientSecretGuard({ srcDir: tempSrc, allowlistPath });
      assert.strictEqual(res.passed, true);
      assert.strictEqual(res.violations.length, 0);
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  await t.test('CLI 실행 시 위반 파일이 있으면 exit code 1 및 상세 에러 출력', () => {
    const file = path.join(tempComponents, 'CliFail.tsx');
    try {
      fs.writeFileSync(file, "'use client';\nconsole.log(userToken);\n");

      const proc = spawnSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          CLIENT_GUARD_SRC_DIR: tempSrc,
          CLIENT_GUARD_ALLOWLIST_PATH: allowlistPath,
        },
        encoding: 'utf8',
      });

      assert.strictEqual(proc.status, 1);
      assert.ok(proc.stderr.includes('FAIL: 1건의 화면 번들 보안 위반이 발견되었습니다.'));
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  // Cleanup
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
});
