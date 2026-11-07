import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupWithholdingTestDb, teardownWithholdingTestDb, WhtTestEnv, makeReq } from './fixtures/pgr5_withholding_fixture';
import { POST as runYearEnd } from '../../src/app/api/v2/engines/withholding/year-end/run/route';
import { GET as getYearEnds } from '../../src/app/api/v2/engines/withholding/year-end/route';
import { GET as getYearEndDetail } from '../../src/app/api/v2/engines/withholding/year-end/[id]/route';

describe('PGR5-WHT: 연말정산 엔진 및 API 검증', () => {
  let env: WhtTestEnv;
  let settleId1: string;

  beforeAll(async () => {
    env = await setupWithholdingTestDb();

    // Additional payroll run for 2026-12 to seed annual numbers matching parity case
    // emp1: taxablePay 36M, pension 1.62M, health 1.26M, ltc 160k, emp 324k, paidTax 1.2M, locPaid 120k
    // (emp1 already has 3M in 2026-01, add remaining in 2026-12)
    const runDecId = crypto.randomUUID();
    await env.adminClient.query(
      `INSERT INTO app.payroll_run (
         id, company_id, document_no, period_start, period_end, formula_version, input_snapshot, status
       ) VALUES ($1, $2, 'PR-2026-12', '2026-12-01', '2026-12-31', 'v1', '{}', 'CALCULATED')`,
      [runDecId, env.seed.companyAId]
    );

    const snapEmp1 = {
      pension: 1620000,
      health: 1260000,
      ltc: 160000,
      employment: 324000,
      income_tax: 1100000,
      local_tax: 110000,
    };
    await env.adminClient.query(
      `INSERT INTO app.payroll_result (
         id, company_id, payroll_run_id, employee_id, attribution_month, payment_date,
         taxable_total_krw, non_taxable_total_krw, gross_amount_krw, deduction_amount_krw,
         net_amount_krw, calculation_snapshot
       ) VALUES ($1, $2, $3, $4, '2026-12-01', '2026-12-25', 33000000, 0, 33000000, 4564000, 28436000, $5)`,
      [crypto.randomUUID(), env.seed.companyAId, runDecId, env.employees.emp1, JSON.stringify(snapEmp1)]
    );

    // emp2: taxablePay 80_000_019, paidTax 8_000_001, localTaxPaid 800_001
    const snapEmp2 = {
      income_tax: 8000001,
      local_tax: 800001,
    };
    await env.adminClient.query(
      `INSERT INTO app.payroll_result (
         id, company_id, payroll_run_id, employee_id, attribution_month, payment_date,
         taxable_total_krw, non_taxable_total_krw, gross_amount_krw, deduction_amount_krw,
         net_amount_krw, calculation_snapshot
       ) VALUES ($1, $2, $3, $4, '2026-12-01', '2026-12-25', 80000019, 0, 80000019, 8800002, 71200017, $5)`,
      [crypto.randomUUID(), env.seed.companyAId, runDecId, env.employees.emp2, JSON.stringify(snapEmp2)]
    );

    await env.adminClient.query(`UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`, [runDecId]);
  });

  afterAll(async () => {
    await teardownWithholdingTestDb(env);
  });

  it('1. 2026 귀속 연말정산 실행 및 parity 값 단언', async () => {
    const deductions = {
      [env.employees.emp1]: { dependents_count: 2, children_8_20: 1 },
      [env.employees.emp2]: { dependents_count: 1, children_8_20: 0 },
    };

    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026, deductions },
    });
    const res = await runYearEnd(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.tax_year).toBe(2026);

    const s1 = body.settlements.find((s: any) => s.employee_id === env.employees.emp1);
    expect(s1).toBeDefined();
    settleId1 = s1.id;
    // Parity 단언: taxablePay 36M, dependents 2, children 1
    // earnedIncomeDeduction 10.65M, personalDeduction 3M, insuranceDeduction 3.364M, taxBase 18.986M,
    // calculatedTax 1.5879M, taxCredits 1.096M, determinedTax 491,900, settlement -708,100
    expect(s1.result.earnedIncomeDeduction).toBe(10650000);
    expect(s1.result.personalDeduction).toBe(3000000);
    expect(s1.result.insuranceDeduction).toBe(3364000);
    expect(s1.result.taxBase).toBe(18986000);
    expect(s1.result.calculatedTax).toBe(1587900);
    expect(s1.result.taxCredits).toBe(1096000);
    expect(s1.result.determinedTax).toBe(491900);
    expect(s1.result.determinedLocalTax).toBe(49190);
    expect(s1.result.settlement).toBe(-708100);
    expect(s1.result.localSettlement).toBe(-70810);

    const s2 = body.settlements.find((s: any) => s.employee_id === env.employees.emp2);
    expect(s2).toBeDefined();
    // Parity 단언: taxablePay 80_000_019, dependents 1, children 0
    // earnedIncomeDeduction 13.75M, personalDeduction 1.5M, taxBase 64.750019M,
    // calculatedTax 9.78M, taxCredits 630k, determinedTax 9.15M, settlement 1,149,999
    expect(s2.result.earnedIncomeDeduction).toBe(13750000);
    expect(s2.result.personalDeduction).toBe(1500000);
    expect(s2.result.taxBase).toBe(64750019);
    expect(s2.result.calculatedTax).toBe(9780000);
    expect(s2.result.taxCredits).toBe(630000);
    expect(s2.result.determinedTax).toBe(9150000);
    expect(s2.result.determinedLocalTax).toBe(915000);
    expect(s2.result.settlement).toBe(1149999);
    expect(s2.result.localSettlement).toBe(114999);

    // GET 단건 및 목록 조회
    const getListReq = makeReq({
      method: 'GET',
      url: 'http://localhost/api/v2/engines/withholding/year-end?tax_year=2026',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const listRes = await getYearEnds(getListReq);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.count).toBeGreaterThanOrEqual(2);

    const getDetReq = makeReq({
      method: 'GET',
      url: `http://localhost/api/v2/engines/withholding/year-end/${settleId1}`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const detRes = await getYearEndDetail(getDetReq, { params: Promise.resolve({ id: settleId1 }) });
    expect(detRes.status).toBe(200);
    const detBody = await detRes.json();
    expect(detBody.data.id).toBe(settleId1);
    expect(detBody.data.settlement_amount_krw).toBe(-708100);
  });

  it('2. 같은 멱등키 재요청 시 캐시된 결과 반환 및 DB 결과 1벌 유지', async () => {
    const fixedIdem = `idem-ye-${crypto.randomUUID()}`;
    const req1 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026, employee_id: env.employees.emp1 },
      idemKey: fixedIdem,
    });
    const res1 = await runYearEnd(req1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const req2 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026, employee_id: env.employees.emp1 },
      idemKey: fixedIdem,
    });
    const res2 = await runYearEnd(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.written_rows).toBe(body1.written_rows);

    const countRes = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.year_end_settlement WHERE company_id = $1 AND tax_year = 2026 AND employee_id = $2`,
      [env.seed.companyAId, env.employees.emp1]
    );
    expect(countRes.rows[0].cnt).toBe(1);
  });

  it('3. 권한 없는 멤버 요청 시 403 (쓰기 0)', async () => {
    const beforeCount = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.year_end_settlement WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenNoPerm,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026 },
    });
    const res = await runYearEnd(req);
    expect(res.status).toBe(403);

    const afterCount = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.year_end_settlement WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    expect(afterCount.rows[0].cnt).toBe(beforeCount.rows[0].cnt);
  });

  it('4. 멀티테넌트: 타 회사(Company B) 데이터 격리 검증', async () => {
    const getB = makeReq({
      method: 'GET',
      url: 'http://localhost/api/v2/engines/withholding/year-end?tax_year=2026',
      token: env.tokenB,
      companyId: env.seed.companyBId,
    });
    const resB = await getYearEnds(getB);
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();
    expect(bodyB.count).toBe(0);
  });

  it('5. 확정 또는 마감된 연말정산 재실행 시 409 (쓰기 0)', async () => {
    // 확정 상태 시 409
    await env.adminClient.query(
      `UPDATE app.year_end_settlement SET status = 'FINALIZED' WHERE id = $1`,
      [settleId1]
    );
    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026, employee_id: env.employees.emp1 },
    });
    const res = await runYearEnd(req);
    expect(res.status).toBe(409);
    await env.adminClient.query(`UPDATE app.year_end_settlement SET status = 'DRAFT' WHERE id = $1`, [settleId1]);

    // 연도 마감(LOCKED) 시 409
    await env.adminClient.query(
      `INSERT INTO app.module_closing_lock (id, company_id, module_type, lock_year_month, is_locked)
       VALUES (app.uuidv7(), $1, 'PAYROLL', '2026-12-01', true)`,
      [env.seed.companyAId]
    );
    try {
      const reqLocked = makeReq({
        method: 'POST',
        url: 'http://localhost/api/v2/engines/withholding/year-end/run',
        token: env.tokenA,
        companyId: env.seed.companyAId,
        body: { tax_year: 2026, employee_id: env.employees.emp1 },
      });
      const resLocked = await runYearEnd(reqLocked);
      expect(resLocked.status).toBe(409);
    } finally {
      await env.adminClient.query(
        `DELETE FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'PAYROLL' AND lock_year_month = '2026-12-01'`,
        [env.seed.companyAId]
      );
    }
  });

  it('6. 변형 입력: 단일 사원 지정 실행 및 급여 없는 연도 0건 처리', async () => {
    const reqSingle = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2026, employee_id: env.employees.emp2 },
    });
    const resSingle = await runYearEnd(reqSingle);
    expect(resSingle.status).toBe(200);
    const bodySingle = await resSingle.json();
    expect(bodySingle.written_rows).toBe(1);

    const reqEmptyYear = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/year-end/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { tax_year: 2024 },
    });
    const resEmpty = await runYearEnd(reqEmptyYear);
    expect(resEmpty.status).toBe(200);
    const bodyEmpty = await resEmpty.json();
    expect(bodyEmpty.written_rows).toBe(0);
  });
});
