import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LOCAL_AI_LOOPBACK_HOST,
  getLocalAiEndpoint,
  getLocalAiStatus,
  installDefaultModel,
  validateModelFileName,
} from '../localAiRuntime';

const MODEL = 'qwen2.5-3b-instruct-q4_k_m.gguf';

describe('localAiRuntime', () => {
  it('localAiRuntime binds strictly to 127.0.0.1 loopback', () => {
    expect(LOCAL_AI_LOOPBACK_HOST).toBe('127.0.0.1');
    expect(getLocalAiEndpoint()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('validateModelFileName rejects traversal and accepts safe .gguf names', () => {
    expect(validateModelFileName(MODEL)).toBe(MODEL);
    expect(() => validateModelFileName('../secret.gguf')).toThrow();
    expect(() => validateModelFileName('dir/model.gguf')).toThrow();
    expect(() => validateModelFileName('script.exe')).toThrow();
  });

  it('getLocalAiStatus defaults to OFF on clean base directory', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-localai-'));
    try {
      const status = await getLocalAiStatus(tmpDir);
      expect(status.running).toBe(false);
      expect(status.starting).toBe(false);
      expect(status.binaryAvailable).toBe(false);
      expect(status.models).toEqual([]);
      expect(status.loopbackHost).toBe('127.0.0.1');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('loopbackFetch', () => {
  it('루프백이 아닌 호스트는 OUTBOUND_BLOCKED_HOST 로 거부한다', async () => {
    const { loopbackFetch } = await import('@/server/outbound/loopbackFetch');
    await expect(loopbackFetch('https://huggingface.co/x')).rejects.toThrow(/OUTBOUND_BLOCKED_HOST: huggingface\.co/);
    await expect(loopbackFetch('not a url')).rejects.toThrow(/OUTBOUND_BLOCKED_HOST: invalid-url/);
  });
});

describe('installDefaultModel — 설치 파일에 포함된 모델', () => {
  let tmpDir = '';

  afterEach(() => {
    vi.unstubAllGlobals();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = '';
  });

  it('설치 파일에 포함된 모델을 data/models 로 복사하고 외부 다운로드를 하지 않는다', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('NETWORK_FORBIDDEN_IN_TEST');
    });
    vi.stubGlobal('fetch', fetchSpy);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-localai-'));
    fs.mkdirSync(path.join(tmpDir, 'runtime', 'models'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'runtime', 'models', MODEL), 'GGUF-TEST');
    const info = await installDefaultModel(tmpDir);
    expect(info.name).toBe(MODEL);
    expect(fs.readFileSync(path.join(tmpDir, 'data', 'models', MODEL), 'utf8')).toBe('GGUF-TEST');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('번들 모델이 없으면 BUNDLED_MODEL_MISSING 으로 거부하고 외부 다운로드를 하지 않는다', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('NETWORK_FORBIDDEN_IN_TEST');
    });
    vi.stubGlobal('fetch', fetchSpy);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-localai-'));
    await expect(installDefaultModel(tmpDir)).rejects.toThrow(/BUNDLED_MODEL_MISSING/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(tmpDir, 'data', 'models', MODEL))).toBe(false);
  });
});
