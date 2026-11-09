import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import { callPostOcr } from './fixtures/w4_s_api';

describe('W4 S-S: 명함 OCR 실패 및 보안 방어 (미고지, 금지필드, 타사파일, 비가용파일)', () => {
  let env: SalesTestEnv;
  let fileAId: string;
  let fileBId: string;
  let pendingFileId: string;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_ocr_fail');
    await withSalesAdmin(env, async (c) => {
      // 회사A 가용 파일
      fileAId = await createTestFileObject(c, env.seed.companyAId, env.seed.branchAId, {
        status: 'AVAILABLE',
        mimeType: 'image/png',
      });
      // 회사B 가용 파일 (타사 파일)
      fileBId = await createTestFileObject(c, env.seed.companyBId, null, {
        status: 'AVAILABLE',
        mimeType: 'image/png',
      });
      // 회사A 업로드 대기 파일
      pendingFileId = await createTestFileObject(c, env.seed.companyAId, env.seed.branchAId, {
        status: 'PENDING_UPLOAD',
        mimeType: 'image/png',
      });
    });
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('구버전 고지 또는 고지 미동의 시 외부 송신 없이 400 거부', async () => {
    const resOldNotice = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileAId,
        notice_version: '2025-01-01-old',
        consent_acknowledged: true,
      },
    });
    expect(resOldNotice.status).toBe(400);

    const resNoConsent = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileAId,
        notice_version: '2026-11-08-v1',
        consent_acknowledged: false,
      },
    });
    expect(resNoConsent.status).toBe(400);
  });

  it('주민번호, 계좌번호 등 금지된 민감정보 항목 선택 시 400 거부', async () => {
    const resForbidden = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileAId,
        selected_fields: ['company_name', 'ssn' as any],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });
    expect(resForbidden.status).toBe(400);
  });

  it('타사(Company B) 소유의 파일 ID로 요청 시 404 차단', async () => {
    const resCrossCompany = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileBId,
        selected_fields: ['company_name', 'contact_name', 'email'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });
    expect(resCrossCompany.status).toBe(404);
  });

  it('AVAILABLE 상태가 아닌 파일(PENDING_UPLOAD) 요청 시 400 거부', async () => {
    const resPending = await callPostOcr({
      ...optA(),
      body: {
        file_id: pendingFileId,
        selected_fields: ['company_name', 'contact_name', 'email'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });
    expect(resPending.status).toBe(400);
  });

  it('존재하지 않는 무작위 UUID 파일 요청 시 404 거부', async () => {
    const resNotFound = await callPostOcr({
      ...optA(),
      body: {
        file_id: crypto.randomUUID(),
        selected_fields: ['company_name', 'contact_name', 'email'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });
    expect(resNotFound.status).toBe(404);
  });
});
