import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound/send';
import { getObjectStore } from '@/server/storage/objectStore';
import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import { callPostOcr } from './fixtures/w4_s_api';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('PGR62 OCR Token Debit & Error Handling', () => {
  let env: SalesTestEnv;
  let fileId: string;
  let safeFetchSpy: any;

  beforeAll(async () => {
    env = await initSalesTestDb('pgr62_ocr');
    await withSalesAdmin(env, async (c) => {
      fileId = await createTestFileObject(c, env.seed.companyAId, env.seed.branchAId, {
        status: 'AVAILABLE',
        mimeType: 'image/png',
      });
    });
    await getObjectStore().put('test-key-' + fileId, PNG, 'image/png');
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('OCR_ENDPOINT', 'https://ocr.example.test/v1/business-card');
    vi.stubEnv('OCR_API_KEY', 'test-ocr-key');
    safeFetchSpy = vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({
        fields: { company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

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
      await withSalesAdmin(env, async (c) => {
        await c.query(
          `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key)
           VALUES ($1, 'GRANT', $2, 'ADMIN', $3, $4)`,
          [companyId, diff, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
        );
      });
    }
  }

  async function countOcrLogs(companyId: string): Promise<number> {
    return await withSalesAdmin(env, async (c) => {
      const res = await c.query(
        `SELECT count(*)::int AS cnt FROM app.ocr_extraction_log WHERE company_id = $1`,
        [companyId]
      );
      return Number(res.rows[0]?.cnt ?? 0);
    });
  }

  const baseReq = (overrideFileId?: string) => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
    body: {
      file_id: overrideFileId || fileId,
      selected_fields: ['company_name', 'contact_name', 'email'],
      notice_version: '2026-11-08-v1',
      consent_acknowledged: true,
    },
  });

  it('K1 성공 차감', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const res = await callPostOcr(baseReq());

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('SUCCESS');
    expect(res.body.parsed_fields.company_name).toBe('테스트상사');
    expect(await getBalance(env.seed.companyAId)).toBe(990);

    await withSalesAdmin(env, async (c) => {
      const ledger = await c.query(
        `SELECT * FROM app.token_ledger WHERE company_id = $1 AND source_id = $2`,
        [env.seed.companyAId, res.body.ocr_job_id]
      );
      expect(ledger.rows).toHaveLength(1);
      const row = ledger.rows[0];
      expect(row.event_type).toBe('OCR_USAGE');
      expect(Number(row.amount)).toBe(-10);
      expect(row.source_type).toBe('ocr_extraction_log');
      expect(row.idempotency_key).toBe(`ocr_business_card:${res.body.ocr_job_id}`);
    });
  });

  it('K2 잔액 부족', async () => {
    await setBalance(env.seed.companyAId, 5);
    const beforeLogs = await countOcrLogs(env.seed.companyAId);

    const res = await callPostOcr(baseReq());
    expect(res.status).toBe(402);
    expect(res.body?.code ?? res.body?.error?.code).toBe('INSUFFICIENT_TOKENS');
    expect(safeFetchSpy).not.toHaveBeenCalled();
    expect(await getBalance(env.seed.companyAId)).toBe(5);
    expect(await countOcrLogs(env.seed.companyAId)).toBe(beforeLogs);
  });

  it('K3 공급자 실패', async () => {
    await setBalance(env.seed.companyAId, 1000);
    safeFetchSpy.mockResolvedValue(new Response('err', { status: 500 }));
    const beforeLogs = await countOcrLogs(env.seed.companyAId);

    const res = await callPostOcr(baseReq());
    expect(res.status).toBe(502);
    expect(res.body?.code ?? res.body?.error?.code).toBe('OCR_PROVIDER_ERROR');
    const rawText = JSON.stringify(res.body);
    expect(rawText).not.toContain('홍길동');
    expect(rawText).not.toContain('코빌테크');
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
    expect(await countOcrLogs(env.seed.companyAId)).toBe(beforeLogs);
  });

  it('K4 운영자 단가', async () => {
    await setBalance(env.seed.companyAId, 1000);
    await withSalesAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.platform_setting (setting_key, value) VALUES ('token_cost.ocr_business_card', '25'::jsonb)`
      );
    });
    try {
      const res = await callPostOcr(baseReq());
      expect(res.status).toBe(201);
      expect(await getBalance(env.seed.companyAId)).toBe(975);
    } finally {
      await withSalesAdmin(env, async (c) => {
        await c.query(`DELETE FROM app.platform_setting WHERE setting_key = 'token_cost.ocr_business_card'`);
      });
    }
  });

  it('K5 파일 못 읽음', async () => {
    let unputFileId = '';
    await withSalesAdmin(env, async (c) => {
      unputFileId = await createTestFileObject(c, env.seed.companyAId, env.seed.branchAId, {
        status: 'AVAILABLE',
        mimeType: 'image/png',
      });
    });
    await setBalance(env.seed.companyAId, 1000);

    const res = await callPostOcr(baseReq(unputFileId));
    expect(res.status).toBe(503);
    expect(res.body?.code ?? res.body?.error?.code).toBe('FILE_READ_FAILED');
    expect(safeFetchSpy).not.toHaveBeenCalled();
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
  });

  it('K6 설정 없음', async () => {
    vi.stubEnv('OCR_ENDPOINT', '');
    await setBalance(env.seed.companyAId, 1000);

    const res = await callPostOcr(baseReq());
    expect(res.status).toBe(503);
    expect(res.body?.code ?? res.body?.error?.code).toBe('OCR_NOT_CONFIGURED');
    expect(safeFetchSpy).not.toHaveBeenCalled();
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
  });

  it('K7 네트워크 예외', async () => {
    safeFetchSpy.mockRejectedValue(new Error('ECONNRESET'));
    await setBalance(env.seed.companyAId, 1000);

    const res = await callPostOcr(baseReq());
    expect(res.status).toBe(502);
    expect(res.body?.code ?? res.body?.error?.code).toBe('OCR_PROVIDER_ERROR');
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
  });
});
