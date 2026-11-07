import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { GET as download } from '../../src/app/api/v2/files/[id]/download/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { fileIntentInput, makePostReq, makeGetReq, makePutBinaryReq } from './fixtures/pgr7_files_fixture';

describe('PGR7-FILE: 가짜 R2 설정 서명 URL·원문 미저장', () => {
  const env = useFilesTestDb();
  function configureR2() {
    vi.stubEnv('OBJECT_STORE', 'r2');
    vi.stubEnv('R2_ACCOUNT_ID', 'fake-pgr7-account');
    vi.stubEnv('R2_BUCKET', 'fake-pgr7-bucket');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'fake-pgr7-access');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'fake-pgr7-secret');
  }

  it('R2 intent는 15분 PUT URL을 한 번만 반환하며 토큰·URL을 outbox에 저장하지 않는다', async () => {
    configureR2();
    const key = randomUUID();
    const request = () => makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed), key);
    const response = await intent(request());
    expect(response.status).toBe(201);
    const data = await response.json();
    const url = new URL(data.upload_url);
    expect(url.host).toBe('fake-pgr7-account.r2.cloudflarestorage.com');
    const object = await env.admin.query('SELECT object_key FROM app.file_object WHERE id = $1', [data.file_id]);
    expect(url.pathname).toBe(`/fake-pgr7-bucket/${object.rows[0].object_key}`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    const outbox = await env.admin.query(
      "SELECT payload FROM app.outbox_event WHERE topic = 'idempotency' AND dedupe_key = $1", [key]);
    expect(outbox.rows[0].payload.responseBody).toEqual({ stored: false });
    const leak = await env.admin.query(
      'SELECT id FROM app.outbox_event WHERE payload::text LIKE $1 OR payload::text LIKE $2',
      [`%${data.upload_token}%`, `%${data.upload_url}%`]);
    expect(leak.rows).toEqual([]);
    const replay = await intent(request());
    expect(replay.status).toBe(409);
    expect((await replay.json()).error.code).toBe('ALREADY_PROCESSED');
  });

  it('R2 AVAILABLE 다운로드는 5분 GET URL이고 로컬 PUT은 404다', async () => {
    configureR2();
    const response = await intent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed)));
    expect(response.status).toBe(201);
    const data = await response.json();
    await env.admin.query("UPDATE app.file_object SET status = 'AVAILABLE' WHERE id = $1", [data.file_id]);
    const result = await download(makeGetReq(`http://localhost/api/v2/files/${data.file_id}/download`,
      env.tokens.tokenA, env.seed.companyAId), { params: Promise.resolve({ id: data.file_id }) });
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.expires_in).toBe(300);
    expect(new URL(body.download_url).searchParams.get('X-Amz-Expires')).toBe('300');
    const local = await upload(makePutBinaryReq('http://localhost/api/v2/files/upload/token', new Uint8Array([1])),
      { params: Promise.resolve({ token: data.upload_token }) });
    expect(local.status).toBe(404);
  });
});
