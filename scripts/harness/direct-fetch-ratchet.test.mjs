import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  evaluateDirectFetchRatchet,
  isTestFile,
} from './direct-fetch-ratchet.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scriptPath = path.join(__dirname, 'direct-fetch-ratchet.mjs');

test('direct-fetch-ratchet unit and broken input tests', async (t) => {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'direct-fetch-ratchet-test-')
  );
  const tempSrc = path.join(tempDir, 'src');
  fs.mkdirSync(tempSrc, { recursive: true });

  const baselinePath = path.join(tempDir, 'baseline.json');

  await t.test('isTestFile identifies test patterns correctly', () => {
    assert.strictEqual(isTestFile('src/components/MyComponent.tsx'), false);
    assert.strictEqual(isTestFile('src/components/MyComponent.test.tsx'), true);
    assert.strictEqual(
      isTestFile('src/components/__tests__/MyComponent.tsx'),
      true
    );
    assert.strictEqual(isTestFile('src/services/order.spec.ts'), true);
  });

  await t.test(
    '깨뜨린 입력: 기준선(1개)을 초과(2개)하면 evaluateDirectFetchRatchet 결과가 passed: false',
    () => {
      fs.writeFileSync(
        path.join(tempSrc, 'fileA.ts'),
        "const res = await fetch('https://example.com');"
      );
      fs.writeFileSync(
        path.join(tempSrc, 'fileB.ts'),
        "const res = await globalThis.fetch('https://example.com');"
      );
      fs.writeFileSync(
        path.join(tempSrc, 'fileC.ts'),
        "import React from 'react';"
      );
      // Test file should be ignored
      fs.writeFileSync(
        path.join(tempSrc, 'fileA.test.ts'),
        "const res = await fetch('https://example.com');"
      );

      fs.writeFileSync(baselinePath, JSON.stringify({ maxFiles: 1 }));

      const res = evaluateDirectFetchRatchet(tempSrc, baselinePath);
      assert.strictEqual(res.currentCount, 2);
      assert.strictEqual(res.passed, false);
      assert.strictEqual(res.canLower, false);
    }
  );

  await t.test('CLI 실행 시 기준선 초과로 exit code 1 및 FAIL 메시지 출력', () => {
    const proc = spawnSync(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        DIRECT_FETCH_SRC_DIR: tempSrc,
        DIRECT_FETCH_BASELINE_PATH: baselinePath,
      },
      encoding: 'utf8',
    });

    assert.strictEqual(proc.status, 1, `Expected exit 1, got ${proc.status}`);
    assert.ok(
      proc.stderr.includes(
        'FAIL: 직접 fetch/axios 호출 파일 수가 기준선(1)을 초과했습니다.'
      )
    );
  });

  await t.test('기준선 이하(2개 허용, 2개 사용) 시 PASS 및 exit code 0', () => {
    fs.writeFileSync(baselinePath, JSON.stringify({ maxFiles: 2 }));
    const res = evaluateDirectFetchRatchet(tempSrc, baselinePath);
    assert.strictEqual(res.passed, true);
    assert.strictEqual(res.canLower, false);

    const proc = spawnSync(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        DIRECT_FETCH_SRC_DIR: tempSrc,
        DIRECT_FETCH_BASELINE_PATH: baselinePath,
      },
      encoding: 'utf8',
    });
    assert.strictEqual(proc.status, 0);
    assert.ok(proc.stdout.includes('PASS: 직접 fetch/axios 호출 파일 수 2개'));
  });

  await t.test('기준선 미만(5개 허용, 2개 사용) 시 canLower 안내 및 exit code 0', () => {
    fs.writeFileSync(baselinePath, JSON.stringify({ maxFiles: 5 }));
    const res = evaluateDirectFetchRatchet(tempSrc, baselinePath);
    assert.strictEqual(res.passed, true);
    assert.strictEqual(res.canLower, true);

    const proc = spawnSync(process.execPath, [scriptPath], {
      env: {
        ...process.env,
        DIRECT_FETCH_SRC_DIR: tempSrc,
        DIRECT_FETCH_BASELINE_PATH: baselinePath,
      },
      encoding: 'utf8',
    });
    assert.strictEqual(proc.status, 0);
    assert.ok(proc.stdout.includes('기준선을 낮출 수 있습니다'));
  });

  // Cleanup
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
});
