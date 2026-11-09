import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initSalesTestDb, cleanupSalesTestDb, withSalesAdmin, type SalesTestEnv } from './fixtures/w4_s_db';
import { callActCrm } from './fixtures/w4_s_api';

describe('W4 S-S: CRM 리드 전환 및 영업 기회 단계 전이 무결성', () => {
  let env: SalesTestEnv;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_crm');
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('리드 적격(QUALIFY) 후 거래처 전환(CONVERT) 원자 처리', async () => {
    let leadId: string;
    await withSalesAdmin(env, async (c) => {
      const res = await c.query(
        `INSERT INTO app.crm_lead (id, company_id, lead_no, name, status)
         VALUES ($1, $2, 'LEAD-FLOW-001', '글로벌파트너스', 'NEW') RETURNING id`,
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
      body: { entity: 'lead', action: 'CONVERT', legal_name: '글로벌파트너스 주식회사' },
    });
    expect(convertRes.status).toBe(200);
    expect(convertRes.body.lead.status).toBe('CONVERTED');
    expect(convertRes.body.party_id).toBeDefined();

    // 생성된 거래처 확인
    await withSalesAdmin(env, async (c) => {
      const pRes = await c.query(`SELECT legal_name, status FROM app.party WHERE id = $1`, [convertRes.body.party_id]);
      expect(pRes.rowCount).toBe(1);
      expect(pRes.rows[0].legal_name).toBe('글로벌파트너스 주식회사');
      expect(pRes.rows[0].status).toBe('ACTIVE');
    });

    // 중복 전환 시도 차단 (400)
    const repeatConvert = await callActCrm(leadId!, {
      ...optA(),
      body: { entity: 'lead', action: 'CONVERT' },
    });
    expect(repeatConvert.status).toBe(400);
  });

  it('영업 기회 단계 전이(TRANSITION) 시 단계 이력(crm_stage_history) 자동 기록', async () => {
    let oppId: string;
    await withSalesAdmin(env, async (c) => {
      const res = await c.query(
        `INSERT INTO app.crm_opportunity (
          id, company_id, branch_id, opportunity_no, party_id, stage, probability, expected_amount_krw, status
        ) VALUES ($1, $2, $3, 'OPP-FLOW-001', $4, 'PROSPECTING', 20.0, 50000000, 'OPEN') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, env.seed.partyId]
      );
      oppId = res.rows[0].id;
    });

    const transRes = await callActCrm(oppId!, {
      ...optA(),
      body: {
        entity: 'opportunity',
        action: 'TRANSITION',
        to_stage: 'PROPOSAL',
        probability: 60.0,
      },
    });

    expect(transRes.status).toBe(200);
    expect(transRes.body.opportunity.stage).toBe('PROPOSAL');
    expect(Number(transRes.body.opportunity.probability)).toBe(60.0);

    // stage_history 테이블에 이력이 안전하게 남았는지 단언
    await withSalesAdmin(env, async (c) => {
      const historyRes = await c.query(
        `SELECT from_stage, to_stage, probability
         FROM app.crm_stage_history
         WHERE opportunity_id = $1 ORDER BY changed_at DESC`,
        [oppId]
      );
      expect(historyRes.rowCount).toBeGreaterThanOrEqual(1);
      expect(historyRes.rows[0].from_stage).toBe('PROSPECTING');
      expect(historyRes.rows[0].to_stage).toBe('PROPOSAL');
      expect(Number(historyRes.rows[0].probability)).toBe(60.0);
    });
  });
});
