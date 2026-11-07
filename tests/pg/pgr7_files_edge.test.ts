import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { makePostReq, makePutBinaryReq, createDummyPdf, fileIntentInput } from './fixtures/pgr7_files_fixture';
import { getObjectStore } from '../../src/server/storage/objectStore';
import { POST as postUploadIntent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as putUploadBinary } from '../../src/app/api/v2/files/upload/[token]/route';
import { POST as postComplete } from '../../src/app/api/v2/files/[id]/complete/route';

describe('PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스', () => {
  const env = useFilesTestDb();

  async function issue(content: string) {
    const dummy = createDummyPdf(content);
    const result = await postUploadIntent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed, dummy)));
    expect(result.status).toBe(201);
    return { dummy, ...await result.json() };
  }

  it('1. 크기·해시 불일치 완료 요청 시 409 반환 및 PENDING_UPLOAD 상태가 유지되어야 한다', async () => {
    const { dummy, file_id, upload_token, upload_url } = await issue('Mismatch-Expected');
    const corruptedBytes = Buffer.from(dummy.bytes);
    corruptedBytes[corruptedBytes.length - 1] ^= 0xff;
    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${upload_url}`, corruptedBytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(putRes.status).toBe(200);
    const compRes = await postComplete(
      makePostReq(`http://localhost/api/v2/files/${file_id}/complete`, env.tokens.tokenA, env.seed.companyAId, {}),
      { params: Promise.resolve({ id: file_id }) });
    expect(compRes.status).toBe(409);
    expect((await compRes.json()).error.code).toBe('CHECKSUM_MISMATCH');
    const dbObj = await env.admin.query('SELECT status FROM app.file_object WHERE id = $1', [file_id]);
    expect(dbObj.rows[0].status).toBe('PENDING_UPLOAD');
    const links = await env.admin.query('SELECT id FROM app.file_link WHERE file_object_id = $1', [file_id]);
    expect(links.rows).toEqual([]);
  });

  it('2. 만료된 토큰으로 업로드 시 거부(410)되고 저장소 부수효과가 없어야 한다', async () => {
    const { dummy, file_id, upload_token, upload_url } = await issue('Expired-Token-Doc');
    await env.admin.query(
      `UPDATE app.file_upload_session SET expires_at = clock_timestamp() - interval '1 hour'
       WHERE file_object_id = $1`, [file_id]);
    const putRes = await putUploadBinary(
      makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(putRes.status).toBe(410);
    const object = await env.admin.query('SELECT object_key FROM app.file_object WHERE id = $1', [file_id]);
    await expect(getObjectStore().get(object.rows[0].object_key)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('3. 같은 토큰으로 두 번 업로드 시 두 번째는 409 거부되어야 한다', async () => {
    const { dummy, upload_token, upload_url } = await issue('Duplicate-Upload-Test');
    const firstPut = await putUploadBinary(
      makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(firstPut.status).toBe(200);
    const secondPut = await putUploadBinary(
      makePutBinaryReq(`http://localhost${upload_url}`, dummy.bytes),
      { params: Promise.resolve({ token: upload_token }) });
    expect(secondPut.status).toBe(409);
  });

  it('4. 허용되지 않은 MIME 타입 요청 시 400 에러를 반환해야 한다', async () => {
    const res = await postUploadIntent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed, createDummyPdf(), {
        original_name: 'malware.exe', mime_type: 'application/x-msdownload',
      })));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('INVALID_MIME_TYPE');
  });

  it('5. DB session 테이블에 업로드 토큰 원문이 노출되지 않아야 한다 (해시 검증)', async () => {
    const { file_id, upload_token } = await issue('Token-Hash-Check');
    const sessionRes = await env.admin.query(
      'SELECT upload_token_hash FROM app.file_upload_session WHERE file_object_id = $1', [file_id]);
    const expectedHashBuf = crypto.createHash('sha256').update(upload_token).digest();
    expect(sessionRes.rows[0].upload_token_hash).toEqual(expectedHashBuf);
    const leakCheck = await env.admin.query(
      `SELECT s.id FROM app.file_upload_session s
       WHERE EXISTS (SELECT 1 FROM jsonb_each_text(to_jsonb(s)) cell WHERE cell.value LIKE $1)
       UNION ALL SELECT id FROM app.outbox_event WHERE payload::text LIKE $1`, [`%${upload_token}%`]);
    expect(leakCheck.rows.length).toBe(0);
  });

  it('저장소 실제 크기가 다르면 완료 409이며 파일·링크는 그대로다', async () => {
    const { file_id } = await issue('Size-Mismatch');
    const row = await env.admin.query('SELECT object_key FROM app.file_object WHERE id = $1', [file_id]);
    await getObjectStore().put(row.rows[0].object_key, new Uint8Array([1]), 'application/pdf');
    const result = await postComplete(makePostReq(`http://localhost/api/v2/files/${file_id}/complete`,
      env.tokens.tokenA, env.seed.companyAId, {}), { params: Promise.resolve({ id: file_id }) });
    expect(result.status).toBe(409);
    expect((await result.json()).error.code).toBe('SIZE_MISMATCH');
    const state = await env.admin.query('SELECT status FROM app.file_object WHERE id = $1', [file_id]);
    expect(state.rows[0].status).toBe('PENDING_UPLOAD');
    const links = await env.admin.query('SELECT id FROM app.file_link WHERE file_object_id = $1', [file_id]);
    expect(links.rows).toEqual([]);
  });
});
