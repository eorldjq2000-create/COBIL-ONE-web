import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getObjectStore, LocalDiskObjectStore, R2ObjectStore } from '../../src/server/storage/objectStore';

describe('PGR4-H: 로컬 객체 저장소와 설정', () => {
  let root: string;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'pgr4h-store-')); });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });

  it('원본 바이트를 저장·조회·삭제하며 같은 키 동시 저장도 안전하다', async () => {
    const store = new LocalDiskObjectStore(root);
    const body = Uint8Array.from([0, 255, 10, 13, 128]);
    expect(store.bucket).toBe('local');
    await Promise.all(Array.from({ length: 8 }, () => store.put('imports/company/hash', body, 'application/octet-stream')));
    expect(await store.get('imports/company/hash')).toEqual(body);
    expect(await readdir(join(root, 'imports/company'))).toEqual(['hash']);
    await store.delete('imports/company/hash');
    await store.delete('imports/company/hash');
    await expect(store.get('imports/company/hash')).rejects.toThrow();
  });

  it.each(['../outside', 'folder/a..b', '/absolute', 'C:/absolute', 'folder\\file', 'file\0name'])
  ('키 %j는 put/get/delete 모두 거부한다', async (key) => {
    const store = new LocalDiskObjectStore(root);
    await expect(store.put(key, new Uint8Array(), 'text/plain')).rejects.toThrow();
    await expect(store.get(key)).rejects.toThrow();
    await expect(store.delete(key)).rejects.toThrow();
    expect(await readdir(root)).toEqual([]);
  });

  it.each([undefined, '', 'unknown', 'LOCAL', ' local '])('OBJECT_STORE=%j는 명시적으로 실패한다', (value) => {
    vi.stubEnv('OBJECT_STORE', value);
    expect(() => getObjectStore()).toThrow();
  });

  it.each([undefined, '', '   '])('local의 DIR=%j는 실패한다', (value) => {
    vi.stubEnv('OBJECT_STORE', 'local');
    vi.stubEnv('OBJECT_STORE_DIR', value);
    expect(() => getObjectStore()).toThrow();
  });

  it('명시된 로컬 디렉터리를 사용한다', async () => {
    vi.stubEnv('OBJECT_STORE', 'local');
    vi.stubEnv('OBJECT_STORE_DIR', root);
    const store = getObjectStore();
    await store.put('configured', new Uint8Array([42]), 'text/plain');
    expect(await store.get('configured')).toEqual(new Uint8Array([42]));
  });

  it.each(['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'])
  ('R2 필수 값 %s가 없으면 실패한다', (missing) => {
    vi.stubEnv('OBJECT_STORE', 'r2');
    vi.stubEnv('R2_ACCOUNT_ID', 'test-account');
    vi.stubEnv('R2_BUCKET', 'test-bucket');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'example-access');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'example-secret');
    vi.stubEnv(missing, undefined);
    expect(() => getObjectStore()).toThrow();
  });

  it('R2 설정을 사용하며 버킷을 알려준다', () => {
    vi.stubEnv('OBJECT_STORE', 'r2');
    vi.stubEnv('R2_ACCOUNT_ID', 'test-account');
    vi.stubEnv('R2_BUCKET', 'test-bucket');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'example-access');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'example-secret');
    const store = getObjectStore();
    expect(store).toBeInstanceOf(R2ObjectStore);
    expect(store.bucket).toBe('test-bucket');
  });

  it.each(['accountId', 'bucket', 'accessKeyId', 'secretAccessKey'])
  ('R2 생성자는 필수 필드 %s가 빠진 설정을 추가 필드가 있어도 거부한다', (missing) => {
    const config: Record<string, string> = {
      accountId: 'test-account', bucket: 'test-bucket',
      accessKeyId: 'example-access', secretAccessKey: 'example-secret',
    };
    delete config[missing];
    config.extra = 'not-a-required-value';
    expect(() => new R2ObjectStore(config as unknown as ConstructorParameters<typeof R2ObjectStore>[0])).toThrow();
  });
});
