import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { getObjectStore, LocalDiskObjectStore } from '../../src/server/storage/objectStore';
import { assertSafeObjectKey } from '../../src/server/storage/keys';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { createDummyPdf, fileIntentInput, makePostReq, makePutBinaryReq } from './fixtures/pgr7_files_fixture';

describe('PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드', () => {
  const env = useFilesTestDb();

  async function issue(overrides: Record<string, unknown> = {}, key = randomUUID()) {
    const body = fileIntentInput(env.seed, createDummyPdf(), overrides);
    const request = () => makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, body, key);
    const response = await intent(request());
    expect(response.status).toBe(201);
    return { ...await response.json(), request };
  }

  it('intent 직후 outbox payload와 세션의 모든 텍스트 열에 실제 토큰 원문이 없다', async () => {
    const { file_id, upload_token } = await issue();
    const sessions = await env.admin.query(
      `SELECT * FROM app.file_upload_session WHERE file_object_id = $1`, [file_id]);
    expect(sessions.rows).toHaveLength(1);
    const leak = await env.admin.query(
      `SELECT id FROM app.outbox_event WHERE payload::text LIKE $1
       UNION ALL
       SELECT s.id FROM app.file_upload_session s
       WHERE EXISTS (SELECT 1 FROM jsonb_each_text(to_jsonb(s)) cell WHERE cell.value LIKE $1)`,
      [`%${upload_token}%`]);
    expect(leak.rows).toEqual([]);
    const audit = await env.admin.query(
      'SELECT id FROM app.audit_event WHERE diff_summary::text LIKE $1', [`%${upload_token}%`]);
    expect(audit.rows).toEqual([]);
  });

  it('같은 멱등 키 재요청은 토큰을 재생·재발급하지 않고 409 ALREADY_PROCESSED다', async () => {
    const issued = await issue();
    const replay = await intent(issued.request());
    expect(replay.status).toBe(409);
    expect((await replay.json()).error.code).toBe('ALREADY_PROCESSED');
    const sessions = await env.admin.query(
      'SELECT id FROM app.file_upload_session WHERE file_object_id = $1', [issued.file_id]);
    expect(sessions.rows).toHaveLength(1);
  });

  it('업로드 토큰은 회사·사용자 ID가 없는 무작위 32바이트 base64url이다', async () => {
    const { upload_token } = await issue();
    expect(upload_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(upload_token, 'base64url')).toHaveLength(32);
    expect(upload_token).not.toContain(env.seed.companyAId);
    expect(upload_token).not.toContain(env.seed.userAId);
  });

  it('같은 토큰 동시 PUT은 하나만 성공하고 실제 저장소 쓰기·객체도 하나다', async () => {
    const dummy = createDummyPdf();
    const { upload_token, upload_url, file_id } = await issue();
    const writes = vi.spyOn(LocalDiskObjectStore.prototype, 'put');
    const originalGet = LocalDiskObjectStore.prototype.get;
    let releaseReads!: () => void;
    const bothRead = new Promise<void>(resolve => { releaseReads = resolve; });
    let reads = 0;
    const lookups = vi.spyOn(LocalDiskObjectStore.prototype, 'get').mockImplementation(async function (key) {
      const snapshot = await originalGet.call(this, key).then(
        data => ({ data, error: undefined }), error => ({ data: undefined, error }));
      if (++reads === 2) releaseReads();
      await bothRead;
      if (snapshot.error) throw snapshot.error;
      return snapshot.data!;
    });
    try {
      const responses = await Promise.all([1, 2].map(() => upload(
        makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
        { params: Promise.resolve({ token: upload_token }) })));
      expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
      expect(writes).toHaveBeenCalledTimes(1);
      lookups.mockRestore();
      const object = await env.admin.query('SELECT object_key FROM app.file_object WHERE id = $1', [file_id]);
      const key = object.rows[0].object_key;
      expect(Buffer.from(await getObjectStore().get(key))).toEqual(dummy.bytes);
      const names = await readdir(join(process.env.OBJECT_STORE_DIR!, env.seed.companyAId));
      expect(names.filter(name => name === key.split('/')[1])).toHaveLength(1);
    } finally {
      lookups.mockRestore();
      writes.mockRestore();
    }
  });

  it('만료 토큰 PUT은 410이고 저장소 객체·선점이 없다', async () => {
    const { file_id, upload_token, upload_url } = await issue();
    await env.admin.query(
      "UPDATE app.file_upload_session SET expires_at = clock_timestamp() - interval '1 minute' WHERE file_object_id = $1",
      [file_id]);
    const result = await upload(makePutBinaryReq(`http://localhost${upload_url}`, createDummyPdf().bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(result.status).toBe(410);
    const record = await env.admin.query(
      `SELECT f.object_key, s.completed_at FROM app.file_object f
       JOIN app.file_upload_session s ON s.file_object_id = f.id WHERE f.id = $1`, [file_id]);
    expect(record.rows[0].completed_at).toBeNull();
    await expect(getObjectStore().get(record.rows[0].object_key)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('위험한 원래 파일명 ../x로 intent를 만들어도 object_key는 회사/UUID다', async () => {
    const { file_id } = await issue({ original_name: '../x' });
    const result = await env.admin.query('SELECT object_key FROM app.file_object WHERE id = $1', [file_id]);
    const key = result.rows[0].object_key;
    expect(key).toMatch(new RegExp(`^${env.seed.companyAId}/[a-f0-9-]{36}$`));
    expect(() => assertSafeObjectKey(key)).not.toThrow();
  });
});
