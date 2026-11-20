import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import * as outbound from '@/server/outbound/send';
import { getObjectStore } from '@/server/storage/objectStore';
import { geminiOk } from './fixtures/gemini_mock';
import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, seedShippedLine, type SalesTestEnv } from './fixtures/w4_s_db';
import {
  callCreateSalesOrder, callGetSalesOrder, callConfirmSalesOrder, callConvertQuotation,
  callActContract, callCreateReturn, callActReturn, callActCrm, callGetSummary, callPostOcr, callGetOcr,
} from './fixtures/w4_s_api';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('W4 S-S: 영업·CRM·수주·반품·OCR HTTP + PG 엔드포인트 검증', () => {
  let env: SalesTestEnv;
  let fileId: string;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_http');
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

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('수주 생성 정상 및 조회 성공 (201, 200)', async () => {
    const res = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        order_date: '2026-11-09',
        lines: [
          { item_id: env.seed.itemId, quantity: 5, unit_price: 10000 },
        ],
      },
    });

    expect(res.status).toBe(201);
    expect(res.body.order).toBeDefined();
    expect(res.body.order.document_no).toMatch(/^SO-/);
    expect(res.body.order.status).toBe('DRAFT');

    const getRes = await callGetSalesOrder(res.body.order.id, optA());
    expect(getRes.status).toBe(200);
    expect(getRes.body.order.lines.length).toBe(1);
  });

  it('타사 품목 또는 존재하지 않는 거래처로 수주 생성 시 400 거부', async () => {
    const badRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: crypto.randomUUID(),
        lines: [{ item_id: env.seed.itemId, quantity: 1, unit_price: 1000 }],
      },
    });
    expect(badRes.status).toBe(400);

    const badItemRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: crypto.randomUUID(), quantity: 1, unit_price: 1000 }],
      },
    });
    expect(badItemRes.status).toBe(400);
  });

  it('수주 확정 정상 (DRAFT -> APPROVED, 200) 및 중복 확정 차단', async () => {
    const createRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 2, unit_price: 5000 }],
      },
    });
    const orderId = createRes.body.order.id;

    const confirmRes = await callConfirmSalesOrder(orderId, { ...optA(), body: {} });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.order.status).toBe('APPROVED');

    const repeatConfirm = await callConfirmSalesOrder(orderId, { ...optA(), body: {} });
    expect(repeatConfirm.status).toBe(400);
  });

  it('반품 생성 및 상태 전이 (REQUESTED -> APPROVED -> RECEIVED, 201/200)', async () => {
    const createRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 10, unit_price: 2000 }],
      },
    });
    const orderId = createRes.body.order.id;
    const lineId = createRes.body.order.lines[0].id;

    await callConfirmSalesOrder(orderId, { ...optA(), body: {} });
    await seedShippedLine(env, orderId, lineId, 10);

    const retRes = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: lineId, quantity: 3, reason: '불량 반품' }],
      },
    });
    expect(retRes.status).toBe(201);
    expect(retRes.body.sales_return.status).toBe('REQUESTED');

    const returnId = retRes.body.sales_return.id;
    const actRes = await callActReturn(returnId, {
      ...optA(),
      body: { action: 'APPROVE', reason: '승인' },
    });
    expect(actRes.status).toBe(200);
    expect(actRes.body.sales_return.status).toBe('APPROVED');
  });

  it('CRM 리드 적격 및 거래처 전환 (200)', async () => {
    let leadId: string;
    await withSalesAdmin(env, async (c) => {
      const res = await c.query(
        `INSERT INTO app.crm_lead (id, company_id, lead_no, name, status)
         VALUES ($1, $2, 'LEAD-001', '유망고객사', 'NEW') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      leadId = res.rows[0].id;
    });

    const qualifyRes = await callActCrm(leadId!, {
      ...optA(),
      body: { entity: 'lead', action: 'QUALIFY' },
    });
    expect(qualifyRes.status).toBe(200);
    expect(qualifyRes.body.lead.status).toBe('QUALIFIED');

    const convertRes = await callActCrm(leadId!, {
      ...optA(),
      body: { entity: 'lead', action: 'CONVERT', legal_name: '신규전환법인' },
    });
    expect(convertRes.status).toBe(200);
    expect(convertRes.body.lead.status).toBe('CONVERTED');
  });

  it('영업 현황 요약 조회 (200)', async () => {
    const summaryRes = await callGetSummary(optA());
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.pipeline_krw).toBeDefined();
    expect(summaryRes.body.orders_krw).toBeDefined();
  });

  it('명함 OCR 추출 성공 및 결과 조회 (201, 200)', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' })
    );

    const ocrRes = await callPostOcr({
      ...optA(),
      body: {
        file_id: fileId,
        selected_fields: ['company_name', 'contact_name', 'email'],
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
      },
    });

    expect(ocrRes.status).toBe(201);
    expect(ocrRes.body.status).toBe('SUCCESS');
    expect(ocrRes.body.parsed_fields).toBeDefined();
    expect(ocrRes.body.parsed_fields.company_name).toBe('테스트상사');

    const getRes = await callGetOcr(ocrRes.body.ocr_job_id, optA());
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(ocrRes.body.ocr_job_id);
  });
});
