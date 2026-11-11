import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound/send';
import { getObjectStore } from '@/server/storage/objectStore';
import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import { callPostOcr } from './fixtures/w4_s_api';
import { geminiOk } from './fixtures/gemini_mock';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('PGR63 Gemini OCR & Cache', () => {
  let env: SalesTestEnv;
  let fileId: string;
  let safeFetchSpy: any;

  beforeAll(async () => {
    env = await initSalesTestDb('pgr63_gem');
    fileId = await createFile(env.seed.companyAId, env.seed.branchAId);
  });
  afterAll(async () => { await cleanupSalesTestDb(env); });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    safeFetchSpy = vi.spyOn(outbound, 'safeFetch').mockImplementation(() =>
      Promise.resolve(geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' }))
    );
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  async function createFile(companyId = env.seed.companyAId, branchId: string | null = env.seed.branchAId) {
    const id = await withSalesAdmin(env, (c) => createTestFileObject(c, companyId, branchId, { status: 'AVAILABLE', mimeType: 'image/png' }));
    await getObjectStore().put('test-key-' + id, PNG, 'image/png');
    return id;
  }

  async function setSha256(fId: string, hex2: string) {
    await withSalesAdmin(env, (c) => c.query(`UPDATE app.file_object SET sha256 = decode(repeat($2, 32), 'hex') WHERE id = $1`, [fId, hex2]));
  }

  async function getBalance(companyId: string): Promise<number> {
    return await withSalesAdmin(env, async (c) => {
      const res = await c.query(
        `SELECT COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
         - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
        [companyId]
      );
      return Number(res.rows[0]?.balance ?? 0);
    });
  }

  async function setBalance(companyId: string, target: number): Promise<void> {
    const diff = target - (await getBalance(companyId));
    if (diff !== 0) {
      await withSalesAdmin(env, (c) =>
        c.query(`INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key)
                 VALUES ($1, 'GRANT', $2, 'ADMIN', $3, $4)`,
                [companyId, diff, crypto.randomUUID(), `grant-${crypto.randomUUID()}`])
      );
    }
  }

  async function countOcrLogs(companyId: string): Promise<number> {
    return await withSalesAdmin(env, async (c) => {
      const res = await c.query(`SELECT count(*)::int AS cnt FROM app.ocr_extraction_log WHERE company_id = $1`, [companyId]);
      return Number(res.rows[0]?.cnt ?? 0);
    });
  }

  const req = (fId: string, fields = ['company_name', 'contact_name', 'email'], token = env.tokenA, compId = env.seed.companyAId, brId = env.seed.branchAId) => ({
    token, companyId: compId, branchId: brId,
    body: { file_id: fId, selected_fields: fields, notice_version: '2026-11-08-v1', consent_acknowledged: true },
  });

  it('G1 요청 형식', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const res = await callPostOcr(req(fileId));
    expect(res.status).toBe(201);
    expect(safeFetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = safeFetchSpy.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(url).not.toContain('key=');
    expect(init.headers['x-goog-api-key']).toBe('test-gemini-key');
    const parsedBody = JSON.parse(init.body);
    expect(parsedBody.contents[0].parts[1].inline_data.mime_type).toBe('image/png');
    expect(typeof parsedBody.contents[0].parts[1].inline_data.data).toBe('string');
    expect(parsedBody.contents[0].parts[1].inline_data.data.length).toBeGreaterThan(0);
    expect(init.allowedKeys).toContain('data');
    expect(init.allowedKeys).toContain('text');
  });

  it('G2 응답 해석', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const res = await callPostOcr(req(fileId));
    expect(res.body.parsed_fields.company_name).toBe('테스트상사');
    expect(res.body.parsed_fields.contact_name).toBe('김시험');
    expect(await getBalance(env.seed.companyAId)).toBe(990);
  });

  it('G3 응답 형식 오류', async () => {
    await setBalance(env.seed.companyAId, 1000);
    safeFetchSpy.mockResolvedValue(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '이건 JSON 아님' }] } }] }), { status: 200 }));
    const res = await callPostOcr(req(fileId));
    expect(res.status).toBe(502);
    expect(res.body?.code ?? res.body?.error?.code).toBe('OCR_PROVIDER_ERROR');
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
  });

  it('G4 키 없음', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    await setBalance(env.seed.companyAId, 1000);
    const res = await callPostOcr(req(fileId));
    expect(res.status).toBe(503);
    expect(res.body?.code ?? res.body?.error?.code).toBe('OCR_NOT_CONFIGURED');
    expect(safeFetchSpy).not.toHaveBeenCalled();
  });

  it('C1 캐시 적중', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const f1 = await createFile();
    const f2 = await createFile();
    await setSha256(f1, 'c1');
    await setSha256(f2, 'c1');
    const res1 = await callPostOcr(req(f1));
    const beforeCount = await countOcrLogs(env.seed.companyAId);
    const res2 = await callPostOcr(req(f2));
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(safeFetchSpy).toHaveBeenCalledTimes(1);
    expect(res2.body.parsed_fields).toEqual(res1.body.parsed_fields);
    expect(res2.body.ocr_job_id).toBe(res1.body.ocr_job_id);
    expect(res2.body.cached).toBe(true);
    expect(await getBalance(env.seed.companyAId)).toBe(990);
    expect(await countOcrLogs(env.seed.companyAId)).toBe(beforeCount);
  });

  it('C2 필드 부족이면 다시 호출', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const f1 = await createFile();
    const f2 = await createFile();
    await setSha256(f1, 'c2');
    await setSha256(f2, 'c2');
    const res1 = await callPostOcr(req(f1));
    expect(res1.status).toBe(201);
    safeFetchSpy.mockImplementation(() =>
      Promise.resolve(geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test', phone: '010-1234-5678' }))
    );
    const res2 = await callPostOcr(req(f2, ['company_name', 'contact_name', 'email', 'phone']));
    expect(res2.status).toBe(201);
    expect(safeFetchSpy).toHaveBeenCalledTimes(2);
    expect(await getBalance(env.seed.companyAId)).toBe(980);
  });

  it('C3 다른 회사는 캐시 안 씀', async () => {
    await setBalance(env.seed.companyAId, 1000);
    await setBalance(env.seed.companyBId, 1000);
    const f1 = await createFile(env.seed.companyAId, env.seed.branchAId);
    await setSha256(f1, 'c3');
    const resA = await callPostOcr(req(f1));
    expect(resA.status).toBe(201);
    const fB = await createFile(env.seed.companyBId, null);
    await setSha256(fB, 'c3');
    const resB = await callPostOcr(req(fB, undefined, env.tokenB, env.seed.companyBId, null));
    expect(resB.status).toBe(201);
    expect(safeFetchSpy).toHaveBeenCalledTimes(2);
    expect(resB.body.ocr_job_id).not.toBe(resA.body.ocr_job_id);
    expect(await getBalance(env.seed.companyBId)).toBe(990);
  });

  it('C4 sha256 없으면 캐시 안 씀', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const f1 = await createFile();
    const f2 = await createFile();
    const res1 = await callPostOcr(req(f1));
    const res2 = await callPostOcr(req(f2));
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(safeFetchSpy).toHaveBeenCalledTimes(2);
    expect(await getBalance(env.seed.companyAId)).toBe(980);
  });

  it('C5 잔액 0 이어도 캐시 적중은 통과', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const f1 = await createFile();
    const f2 = await createFile();
    await setSha256(f1, 'c5');
    await setSha256(f2, 'c5');
    const res1 = await callPostOcr(req(f1));
    expect(res1.status).toBe(201);
    await setBalance(env.seed.companyAId, 0);
    const res2 = await callPostOcr(req(f2));
    expect(res2.status).toBe(201);
    expect(res2.body.cached).toBe(true);
    expect(await getBalance(env.seed.companyAId)).toBe(0);
  });
});
