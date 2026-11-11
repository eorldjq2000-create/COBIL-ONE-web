import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound/send';
import { getObjectStore } from '@/server/storage/objectStore';
import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import { callPostOcr, callGetOcr } from './fixtures/w4_s_api';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('W4 S-S: 명함 OCR 추출 정상 흐름 및 개인정보 마스킹 검증', () => {
  let env: SalesTestEnv;
  let fileId: string;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_ocr');
    await withSalesAdmin(env, async (c) => {
      fileId = await createTestFileObject(c, env.seed.companyAId, env.seed.branchAId, {
        status: 'AVAILABLE',
        mimeType: 'image/png',
      });
      await c.query(
        `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key)
         VALUES ($1, 'GRANT', 1000, 'ADMIN', $2, $3)`,
        [env.seed.companyAId, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
      );
    });
    await getObjectStore().put('test-key-' + fileId, PNG, 'image/png');
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  beforeEach(() => {
    vi.stubEnv('OCR_ENDPOINT', 'https://ocr.example.test/v1/business-card');
    vi.stubEnv('OCR_API_KEY', 'test-ocr-key');
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({
        fields: {
          company_name: '테스트상사',
          contact_name: '김시험',
          email: 'kim@example.test',
          phone: '010-1234-5678',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('기본 필수 항목(회사명, 담당자명, 이메일) 정상 추출 (201)', async () => {
    const res = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileId,
        selected_fields: ['company_name', 'contact_name', 'email'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('SUCCESS');
    expect(res.body.ocr_job_id).toBeDefined();
    expect(res.body.parsed_fields.company_name).toBeDefined();
    expect(res.body.parsed_fields.contact_name).toBeDefined();
    expect(res.body.parsed_fields.email).toBeDefined();
    // 비선택 필드는 반환되지 않아야 함
    expect(res.body.parsed_fields.phone).toBeUndefined();
  });

  it('추출 결과 ID 조회 (200) 및 원시 민감 텍스트 미노출 단언', async () => {
    const postRes = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileId,
        selected_fields: ['company_name', 'contact_name', 'email', 'phone'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });
    const jobId = postRes.body.ocr_job_id;

    const getRes = await callGetOcr(jobId, optA());
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(jobId);
    expect(getRes.body.status).toBe('SUCCESS');

    // DB ocr_extraction_log 테이블 검증: raw_text에 원시 민감정보가 없어야 함
    await withSalesAdmin(env, async (c) => {
      const logRes = await c.query(`SELECT raw_text, provider FROM app.ocr_extraction_log WHERE id = $1`, [jobId]);
      expect(logRes.rowCount).toBe(1);
      expect(logRes.rows[0].raw_text).toBe('[REDACTED_ORIGINAL_TEXT]');
    });
  });
});
