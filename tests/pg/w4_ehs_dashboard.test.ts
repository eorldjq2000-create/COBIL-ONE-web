import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { initR8Db, cleanupR8Db, type R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';

describe('W4 Q-U1: 환경안전(EHS) 대시보드 백엔드 자원 검증 (w4_ehs_dashboard)', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let coB: string;

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  it('1. ehs-risks: 위험성평가 항목 등록 및 조회', async () => {
    const riskNo = `RSK-${crypto.randomBytes(4).toString('hex')}`;
    const createRes = await api.create('ehs-risks', {
      token: tokenA,
      companyId: coA,
      body: {
        risk_no: riskNo,
        hazard: '고압 배관 누출 위험',
        likelihood: 2,
        impact: 4,
      },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('IDENTIFIED');

    const listRes = await api.list('ehs-risks', { token: tokenA, companyId: coA });
    expect(listRes.status).toBe(200);
    const found = listRes.body.rows.find((r: any) => r.risk_no === riskNo);
    expect(found).toBeDefined();
    expect(found.hazard).toBe('고압 배관 누출 위험');
  });

  it('2. ehs-inspections: 안전점검 항목 등록 및 조회', async () => {
    const inspNo = `INSP-${crypto.randomBytes(4).toString('hex')}`;
    const createRes = await api.create('ehs-inspections', {
      token: tokenA,
      companyId: coA,
      body: {
        inspection_no: inspNo,
        inspected_on: '2026-11-10',
        equipment_id: env.ids.equipment,
        result: { status: 'PASS', score: 95 },
      },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('OPEN');

    const listRes = await api.list('ehs-inspections', { token: tokenA, companyId: coA });
    expect(listRes.status).toBe(200);
    const found = listRes.body.rows.find((r: any) => r.inspection_no === inspNo);
    expect(found).toBeDefined();
  });

  it('3. ehs-incidents: 안전사고 항목 등록 및 조회', async () => {
    const incNo = `INC-${crypto.randomBytes(4).toString('hex')}`;
    const createRes = await api.create('ehs-incidents', {
      token: tokenA,
      companyId: coA,
      body: {
        incident_no: incNo,
        equipment_id: env.ids.equipment,
        occurred_at: '2026-11-10T10:00:00+09:00',
        severity: 'LOW',
        description: '사무실 복도 미끄러짐 아차사고',
      },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('REPORTED');

    const listRes = await api.list('ehs-incidents', { token: tokenA, companyId: coA });
    expect(listRes.status).toBe(200);
    const found = listRes.body.rows.find((r: any) => r.incident_no === incNo);
    expect(found).toBeDefined();
    expect(found.severity).toBe('LOW');
  });

  it('4. ehs-reviews: 반기 경영검토 등록 및 테넌트 격리 검증', async () => {
    const reviewSourceId = crypto.randomUUID();
    const createRes = await api.create('ehs-reviews', {
      token: tokenA,
      companyId: coA,
      body: {
        source_type: 'SEMI_ANNUAL_REVIEW',
        source_id: reviewSourceId,
        reviewed_at: '2026-11-10T14:00:00+09:00',
        conclusion: '안전보건 경영책임자 적합 확인',
      },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('PENDING');

    // A사 조회 시 존재
    const listResA = await api.list('ehs-reviews', { token: tokenA, companyId: coA });
    expect(listResA.status).toBe(200);
    const foundA = listResA.body.rows.find((r: any) => r.source_id === reviewSourceId);
    expect(foundA).toBeDefined();

    // B사 조회 시 A사 항목 격리 (미노출)
    const listResB = await api.list('ehs-reviews', { token: tokenB, companyId: coB });
    expect(listResB.status).toBe(200);
    const foundB = listResB.body.rows.find((r: any) => r.source_id === reviewSourceId);
    expect(foundB).toBeUndefined();
  });
});
