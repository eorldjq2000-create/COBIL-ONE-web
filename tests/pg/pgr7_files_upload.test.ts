import { describe, expect, it, vi } from 'vitest';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { getObjectStore, LocalDiskObjectStore } from '../../src/server/storage/objectStore';
import { HttpError } from '../../src/server/http/errors';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { createDummyPdf, fileIntentInput, makePostReq, makePutBinaryReq } from './fixtures/pgr7_files_fixture';

describe('PGR7-FILE: 업로드 선점 롤백·저장소 독립성', () => {
  const env = useFilesTestDb();

  async function issue() {
    const dummy = createDummyPdf();
    const response = await intent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed, dummy)));
    expect(response.status).toBe(201);
    return { dummy, ...await response.json() };
  }
  async function record(id: string) {
    const result = await env.admin.query(
      `SELECT s.completed_at, f.object_key FROM app.file_upload_session s
       JOIN app.file_object f ON f.id = s.file_object_id WHERE f.id = $1`, [id]);
    return result.rows[0];
  }

  it.each(['Error', 'HttpError'])('저장 실패 %s는 선점을 롤백하고 토큰을 응답·로그에 남기지 않는다', async kind => {
    const issued = await issue();
    const message = `test-storage-error-${issued.upload_token}`;
    const error = kind === 'HttpError' ? new HttpError(503, 'STORAGE_UNAVAILABLE', message) : new Error(message);
    const writes = vi.spyOn(LocalDiskObjectStore.prototype, 'put')
      .mockRejectedValueOnce(error);
    const logs = vi.spyOn(console, 'error').mockImplementation(() => {});
    const put = () => upload(makePutBinaryReq(`http://localhost${issued.upload_url}`, issued.dummy.bytes),
      { params: Promise.resolve({ token: issued.upload_token }) });
    try {
      const result = await put();
      expect(result.status).toBe(kind === 'HttpError' ? 503 : 500);
      expect(await result.text()).not.toContain(issued.upload_token);
      expect(JSON.stringify(logs.mock.calls)).not.toContain(issued.upload_token);
      const file = await record(issued.file_id);
      expect(file.completed_at).toBeNull();
      await expect(getObjectStore().get(file.object_key)).rejects.toMatchObject({ code: 'ENOENT' });
      expect((await put()).status).toBe(200);
      expect((await record(issued.file_id)).completed_at).toBeInstanceOf(Date);
    } finally {
      writes.mockRestore();
      logs.mockRestore();
    }
  });

  it.each([0, 1, 26])('잘못된 본문 길이 %s는 400·부수효과 0이며 같은 토큰 재시도가 가능하다', async size => {
    const issued = await issue();
    const result = await upload(makePutBinaryReq(`http://localhost${issued.upload_url}`, new Uint8Array(size)),
      { params: Promise.resolve({ token: issued.upload_token }) });
    expect(result.status).toBe(400);
    const file = await record(issued.file_id);
    expect(file.completed_at).toBeNull();
    await expect(getObjectStore().get(file.object_key)).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await upload(makePutBinaryReq(`http://localhost${issued.upload_url}`, issued.dummy.bytes),
      { params: Promise.resolve({ token: issued.upload_token }) })).status).toBe(200);
  });

  it('업로드 후 저장소 객체가 없어져도 사용한 토큰은 409다', async () => {
    const issued = await issue();
    const put = () => upload(makePutBinaryReq(`http://localhost${issued.upload_url}`, issued.dummy.bytes),
      { params: Promise.resolve({ token: issued.upload_token }) });
    expect((await put()).status).toBe(200);
    const file = await record(issued.file_id);
    await getObjectStore().delete(file.object_key);
    expect((await put()).status).toBe(409);
    await expect(getObjectStore().get(file.object_key)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each(['bad.token', 'A'.repeat(43)])('알 수 없는 토큰 %s는 404다', async token => {
    const result = await upload(makePutBinaryReq('http://localhost/api/v2/files/upload/unknown', new Uint8Array([1])),
      { params: Promise.resolve({ token }) });
    expect(result.status).toBe(404);
  });
});
