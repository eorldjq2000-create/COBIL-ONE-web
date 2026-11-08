import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { POST } from '../../src/app/api/v2/imports/route';
import { LocalDiskObjectStore } from '../../src/server/storage/objectStore';
import { setupTestEnvironment, teardownTestEnvironment, makeRequest, TestEnv } from './fixtures/pgr2b_helper';

describe('PGR4-H: 가져오기 원본 보관', () => {
  let env: TestEnv;
  let root: string;
  const bytes = Buffer.from('\ufeff코드,상호\r\nPGR4H01,원본업체\r\n', 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const input = {
    target_type: 'party', source_system: 'PGR4-H', file_name: '원본.csv',
    mime: 'text/csv', content_base64: bytes.toString('base64'),
  };
  const upload = (key: string, overrides = {}, token = env.tokenA, company = env.seed.companyAId) =>
    POST(makeRequest('http://localhost/api/v2/imports', 'POST', token, company, { ...input, ...overrides }, key));
  const fileFor = async (jobId: string) => (await env.adminClient.query(
    `SELECT f.* FROM app.file_object f JOIN app.import_job j ON j.file_object_id = f.id WHERE j.id = $1`, [jobId]
  )).rows[0];

  beforeAll(async () => {
    env = await setupTestEnvironment('pgr4h_import');
    root = await mkdtemp(join(tmpdir(), 'pgr4h-import-'));
  });
  beforeEach(() => {
    vi.stubEnv('OBJECT_STORE', 'local');
    vi.stubEnv('OBJECT_STORE_DIR', root);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  afterAll(async () => {
    await teardownTestEnvironment(env);
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('업로드는 AVAILABLE 메타데이터와 원본 바이트를 남기고 재요청은 저장하지 않는다', async () => {
    const put = vi.spyOn(LocalDiskObjectStore.prototype, 'put');
    const first = await upload('import-original');
    expect(first.status).toBe(201);
    const result = await first.json();
    expect(result.total_rows).toBe(1);
    const file = await fileFor(result.job_id);
    expect(file).toMatchObject({
      status: 'AVAILABLE', bucket: 'local', object_key: `imports/${env.seed.companyAId}/${sha256}`,
      original_name: input.file_name, mime_type: input.mime, size_bytes: String(bytes.byteLength),
    });
    expect(file.sha256.toString('hex')).toBe(sha256);
    expect(await readFile(join(root, file.object_key))).toEqual(bytes);
    const replay = await upload('import-original');
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(result);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('다른 멱등 키의 동시 중복 업로드도 파일 1개를 공유한다', async () => {
    const responses = await Promise.all([upload('import-duplicate-a'), upload('import-duplicate-b')]);
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    const [a, b] = await Promise.all(responses.map((r) => r.json()));
    expect(a.job_id).not.toBe(b.job_id);
    expect((await fileFor(a.job_id)).id).toBe((await fileFor(b.job_id)).id);
    expect(await readdir(join(root, 'imports', env.seed.companyAId))).toEqual([sha256]);
  });

  it('다른 회사의 같은 원본은 회사별 경로와 메타데이터로 격리한다', async () => {
    const response = await upload('import-company-b', {}, env.tokenB, env.seed.companyBId);
    expect(response.status).toBe(201);
    const file = await fileFor((await response.json()).job_id);
    expect(file.company_id).toBe(env.seed.companyBId);
    expect(file.object_key).toBe(`imports/${env.seed.companyBId}/${sha256}`);
    expect(await readFile(join(root, file.object_key))).toEqual(bytes);
  });

  it('권한 없는 멤버·다른 회사·잘못된 파일은 저장소에 쓰지 않는다', async () => {
    const put = vi.spyOn(LocalDiskObjectStore.prototype, 'put');
    const before = await readdir(root, { recursive: true });
    expect((await upload('import-forbidden', {}, env.tokenNoPerm)).status).toBe(403);
    // begin_request의 회사 불일치(멤버십 없음)는 42501 FORBIDDEN(403)으로 처리된다.
    expect((await upload('import-cross-company', {}, env.tokenB)).status).toBe(403);
    expect((await upload('import-bad-mime', { mime: 'application/pdf' })).status).toBe(400);
    expect((await upload('import-bad-target', { target_type: 'unknown' })).status).toBe(400);
    expect(put).not.toHaveBeenCalled();
    expect(await readdir(root, { recursive: true })).toEqual(before);
  });

  it('저장소 오류는 DB 쓰기를 막고 내부 파일 경로를 응답에 노출하지 않는다', async () => {
    const blocked = join(root, 'blocked-root');
    await writeFile(blocked, 'not a directory');
    vi.stubEnv('OBJECT_STORE_DIR', blocked);
    const response = await upload('import-store-failed');
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain(blocked);
    const jobs = await env.adminClient.query(
      `SELECT count(*) FROM app.import_job WHERE idempotency_key = 'import-store-failed'`
    );
    expect(Number(jobs.rows[0].count)).toBe(0);
  });

  it('DB 실패 후 객체를 보존하고 같은 해시 재시도에서 재사용한다', async () => {
    const orphanBytes = Buffer.from('code,name\r\nORPHAN,retry\r\n');
    const hash = createHash('sha256').update(orphanBytes).digest('hex');
    const objectKey = `imports/${env.seed.companyAId}/${hash}`;
    const body = { content_base64: orphanBytes.toString('base64'), file_name: 'bad\0.csv' };
    expect((await upload('import-db-failed', body)).status).toBe(500);
    expect(await readFile(join(root, objectKey))).toEqual(orphanBytes);
    const missing = await env.adminClient.query('SELECT count(*) FROM app.file_object WHERE object_key = $1', [objectKey]);
    expect(Number(missing.rows[0].count)).toBe(0);
    expect((await upload('import-db-failed', { ...body, file_name: 'retry.csv' })).status).toBe(201);
    expect(await readFile(join(root, objectKey))).toEqual(orphanBytes);
    expect((await readdir(join(root, 'imports', env.seed.companyAId))).filter((name) => name === hash)).toHaveLength(1);
  });

  it('격리된 기존 객체를 새 업로드로 AVAILABLE로 승격하지 않는다', async () => {
    const key = `imports/${env.seed.companyAId}/${sha256}`;
    await env.adminClient.query("UPDATE app.file_object SET status = 'QUARANTINED' WHERE object_key = $1", [key]);
    try {
      expect((await upload('import-quarantined')).status).toBe(409);
      const result = await env.adminClient.query('SELECT status FROM app.file_object WHERE object_key = $1', [key]);
      expect(result.rows[0].status).toBe('QUARANTINED');
    } finally {
      await env.adminClient.query("UPDATE app.file_object SET status = 'AVAILABLE' WHERE object_key = $1", [key]);
    }
  });
});
