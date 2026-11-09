import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST as intent } from '../../src/app/api/v2/files/upload-intent/route';
import { PUT as upload } from '../../src/app/api/v2/files/upload/[token]/route';
import { useFilesTestDb } from './fixtures/pgr7_files_env';
import { createDummyPdf, fileIntentInput, makePostReq } from './fixtures/pgr7_files_fixture';

describe('W4 authenticated same-origin R2 upload: real PG + HTTP, R2 transport stub', () => {
  const env = useFilesTestDb();
  const transport = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubEnv('OBJECT_STORE', 'r2');
    vi.stubEnv('R2_ACCOUNT_ID', 'w4-test-account');
    vi.stubEnv('R2_BUCKET', 'w4-test-bucket');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'fixture-access');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'fixture-secret');
    vi.stubGlobal('fetch', transport.mockReset().mockResolvedValue(new Response(null, { status: 200 })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function issue() {
    const dummy = createDummyPdf();
    const response = await intent(makePostReq('http://localhost/api/v2/files/upload-intent',
      env.tokens.tokenA, env.seed.companyAId, fileIntentInput(env.seed, dummy)));
    expect(response.status).toBe(201);
    return { dummy, ...await response.json() } as { dummy: typeof dummy; file_id: string; upload_token: string };
  }
  async function record(fileId: string) {
    return (await env.admin.query(`SELECT s.id,s.completed_at,f.status FROM app.file_upload_session s
      JOIN app.file_object f ON f.id=s.file_object_id WHERE f.id=$1`, [fileId])).rows[0];
  }
  function put(issued: Awaited<ReturnType<typeof issue>>, body = issued.dummy.bytes,
    actor = env.tokens.tokenA, company = env.seed.companyAId, branch?: string) {
    return upload(new Request('http://localhost/api/v2/files/upload/redacted', {
      method: 'PUT', body: new Uint8Array(body), headers: { authorization: `Bearer ${actor}`,
        'x-company-id': company, 'idempotency-key': randomUUID(),
        ...(branch ? { 'x-branch-id': branch } : {}) },
    }), { params: Promise.resolve({ token: issued.upload_token }) });
  }

  it('바이너리·서명된 허용 호스트를 유지하고 토큰은 한 번만 쓴다', async () => {
    const issued = await issue();
    const response = await put(issued);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, size_bytes: issued.dummy.size });
    expect(transport).toHaveBeenCalledTimes(1);
    const [target, init] = transport.mock.calls[0];
    expect(new URL(String(target)).hostname).toBe('w4-test-account.r2.cloudflarestorage.com');
    expect(new Headers(init?.headers).has('authorization')).toBe(true);
    expect(Buffer.from(init?.body as Uint8Array).equals(issued.dummy.bytes)).toBe(true);
    expect((await record(issued.file_id)).completed_at).toBeInstanceOf(Date);
    expect((await put(issued)).status).toBe(409);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('만료·다른 계정·타 회사·허용 밖 지점은 외부 전송과 선점이 없다', async () => {
    const issued = await issue();
    expect((await put(issued, issued.dummy.bytes, env.tokens.tokenB)).status).toBe(403);
    expect((await put(issued, issued.dummy.bytes, env.tokens.tokenA, env.seed.companyBId)).status).toBe(403);
    expect((await put(issued, issued.dummy.bytes, env.tokens.tokenA, env.seed.companyAId, randomUUID())).status).toBe(403);
    expect((await record(issued.file_id)).completed_at).toBeNull();
    await env.admin.query("UPDATE app.file_upload_session SET expires_at=clock_timestamp()-interval '1 second' WHERE file_object_id=$1", [issued.file_id]);
    expect((await put(issued)).status).toBe(410);
    expect((await record(issued.file_id)).completed_at).toBeNull();
    expect(transport).not.toHaveBeenCalled();
  });

  it.each(['short', 'long', 'checksum'])('%s 본문은 400이며 같은 세션으로 정상 재시도할 수 있다', async kind => {
    const issued = await issue();
    const invalid = kind === 'short' ? issued.dummy.bytes.subarray(1)
      : kind === 'long' ? Buffer.concat([issued.dummy.bytes, Buffer.from('x')]) : Buffer.alloc(issued.dummy.size);
    expect((await put(issued, invalid)).status).toBe(400);
    expect((await record(issued.file_id)).completed_at).toBeNull();
    expect(transport).not.toHaveBeenCalled();
    expect((await put(issued)).status).toBe(200);
  });

  it('R2 전송 실패는 토큰 선점을 롤백하고 민감 값은 응답·로그에 남기지 않는다', async () => {
    const issued = await issue();
    const logs = vi.spyOn(console, 'error').mockImplementation(() => {});
    transport.mockRejectedValueOnce(new Error(`storage-${issued.upload_token}`));
    const response = await put(issued);
    expect(response.status).toBe(500);
    expect((await response.text()).includes(issued.upload_token)).toBe(false);
    expect(JSON.stringify(logs.mock.calls).includes(issued.upload_token)).toBe(false);
    expect((await record(issued.file_id)).completed_at).toBeNull();
    expect((await put(issued)).status).toBe(200);
    logs.mockRestore();
  });

  it('같은 토큰의 동시 요청은 R2 PUT 한 번과 200/409로 수렴한다', async () => {
    const issued = await issue();
    const responses = await Promise.all([put(issued), put(issued)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
