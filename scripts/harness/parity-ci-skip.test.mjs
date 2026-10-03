import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SKIP_MESSAGE = '[SKIP] CI 에는 형제 저장소 COBIL-admin 이 없다 — 로컬·pre-push 에서 검사';

test('rules-parity CI skip and failure behavior', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-test-rules-'));
  const scriptPath = path.join(__dirname, 'rules-parity.mjs');

  const localFile = path.join(tempDir, 'local.rules');
  const diffFile = path.join(tempDir, 'diff.rules');
  const missingFile = path.join(tempDir, 'missing.rules');

  fs.writeFileSync(localFile, 'match /doc { allow read: if true; }');
  fs.writeFileSync(diffFile, 'match /doc { allow read: if false; }');

  try {
    await t.test('env 있음 + 파일 없음 -> exit 0, SKIP 출력', () => {
      const res = spawnSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          GITHUB_ACTIONS: 'true',
          RULES_PARITY_LOCAL: localFile,
          RULES_PARITY_TARGET: missingFile,
        },
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 0, `Expected exit code 0, got ${res.status}`);
      assert.ok(
        res.stdout.includes(SKIP_MESSAGE),
        `Expected stdout to include SKIP message, got: ${res.stdout}`
      );
    });

    await t.test('env 없음 + 파일 없음 -> exit 1', () => {
      const env = { ...process.env };
      delete env.GITHUB_ACTIONS;
      env.RULES_PARITY_LOCAL = localFile;
      env.RULES_PARITY_TARGET = missingFile;

      const res = spawnSync(process.execPath, [scriptPath], {
        env,
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 1, `Expected exit code 1, got ${res.status}`);
    });

    await t.test('파일 있고 다르면 env 있어도 FAIL', () => {
      const res = spawnSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          GITHUB_ACTIONS: 'true',
          RULES_PARITY_LOCAL: localFile,
          RULES_PARITY_TARGET: diffFile,
        },
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 1, `Expected exit code 1, got ${res.status}`);
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('indexes-parity CI skip and failure behavior', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-test-indexes-'));
  const scriptPath = path.join(__dirname, 'indexes-parity.mjs');

  const localFile = path.join(tempDir, 'local.json');
  const diffFile = path.join(tempDir, 'diff.json');
  const missingFile = path.join(tempDir, 'missing.json');

  fs.writeFileSync(localFile, JSON.stringify({ indexes: [], fieldOverrides: [] }));
  fs.writeFileSync(
    diffFile,
    JSON.stringify({
      indexes: [
        {
          collectionGroup: 'DiffCollection',
          queryScope: 'COLLECTION',
          fields: [{ fieldPath: 'fieldA', order: 'ASCENDING' }],
        },
      ],
      fieldOverrides: [],
    })
  );

  try {
    await t.test('env 있음 + 파일 없음 -> exit 0, SKIP 출력', () => {
      const res = spawnSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          GITHUB_ACTIONS: 'true',
          INDEXES_PARITY_LOCAL: localFile,
          INDEXES_PARITY_TARGET: missingFile,
        },
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 0, `Expected exit code 0, got ${res.status}`);
      assert.ok(
        res.stdout.includes(SKIP_MESSAGE),
        `Expected stdout to include SKIP message, got: ${res.stdout}`
      );
    });

    await t.test('env 없음 + 파일 없음 -> exit 1', () => {
      const env = { ...process.env };
      delete env.GITHUB_ACTIONS;
      env.INDEXES_PARITY_LOCAL = localFile;
      env.INDEXES_PARITY_TARGET = missingFile;

      const res = spawnSync(process.execPath, [scriptPath], {
        env,
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 1, `Expected exit code 1, got ${res.status}`);
    });

    await t.test('파일 있고 다르면 env 있어도 FAIL', () => {
      const res = spawnSync(process.execPath, [scriptPath], {
        env: {
          ...process.env,
          GITHUB_ACTIONS: 'true',
          INDEXES_PARITY_LOCAL: localFile,
          INDEXES_PARITY_TARGET: diffFile,
        },
        encoding: 'utf8',
      });
      assert.strictEqual(res.status, 1, `Expected exit code 1, got ${res.status}`);
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
