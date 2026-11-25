import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  LOCAL_AI_LOOPBACK_HOST,
  getLocalAiEndpoint,
  getLocalAiStatus,
  validateModelFileName,
} from '../localAiRuntime';

test('localAiRuntime binds strictly to 127.0.0.1 loopback', () => {
  assert.equal(LOCAL_AI_LOOPBACK_HOST, '127.0.0.1');
  assert.match(getLocalAiEndpoint(), /^http:\/\/127\.0\.0\.1:\d+$/);
});

test('validateModelFileName rejects traversal and accepts safe .gguf names', () => {
  assert.equal(validateModelFileName('qwen2.5-3b-instruct-q4_k_m.gguf'), 'qwen2.5-3b-instruct-q4_k_m.gguf');
  assert.throws(() => validateModelFileName('../secret.gguf'));
  assert.throws(() => validateModelFileName('dir/model.gguf'));
  assert.throws(() => validateModelFileName('script.exe'));
});

test('getLocalAiStatus defaults to OFF on clean base directory', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-localai-'));
  try {
    const status = await getLocalAiStatus(tmpDir);
    assert.equal(status.running, false);
    assert.equal(status.starting, false);
    assert.equal(status.binaryAvailable, false);
    assert.deepEqual(status.models, []);
    assert.equal(status.loopbackHost, '127.0.0.1');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
