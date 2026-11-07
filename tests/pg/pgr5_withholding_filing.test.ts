import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupWithholdingTestDb, teardownWithholdingTestDb, WhtTestEnv, makeReq } from './fixtures/pgr5_withholding_fixture';
import { POST as runFiling } from '../../src/app/api/v2/engines/withholding/filing/run/route';
import { GET as getFilings } from '../../src/app/api/v2/engines/withholding/filing/route';
import { GET as getFilingDetail } from '../../src/app/api/v2/engines/withholding/filing/[id]/route';

describe('PGR5-WHT: 원천세 집계 엔진 및 API 검증', () => {
  let env: WhtTestEnv;
  let filingId: string;

  beforeAll(async () => {
    env = await setupWithholdingTestDb();
  });

  afterAll(async () => {
    await teardownWithholdingTestDb(env);
  });

  it('1. 시드 급여 결과로 2026-01 원천세 집계 실행 및 parity 단언', async () => {
    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
    });
    const res = await runFiling(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.period_month).toBe('2026-01');
    expect(body.status).toBe('DRAFT');
    expect(body.document_no).toMatch(/^WHT-\d{4}-\d{8}$/);
    filingId = body.id;

    // 단언: 총합계 및 각 코드별 집계 (A01, A02, A04, A25)
    expect(body.summary.people).toBe(4);
    expect(body.summary.total_paid).toBe(6099999);
    expect(body.summary.income_tax).toBe(180123);
    expect(body.summary.local_tax).toBe(18012);

    const rowMap = new Map(body.rows.map((r: any) => [r.code, r]));
    expect(rowMap.get('A01')?.people).toBe(1);
    expect(rowMap.get('A01')?.total_paid).toBe(3000000);
    expect(rowMap.get('A02')?.people).toBe(1);
    expect(rowMap.get('A02')?.total_paid).toBe(2000000);
    expect(rowMap.get('A04')?.people).toBe(1);
    expect(rowMap.get('A04')?.total_paid).toBe(99999);
    expect(rowMap.get('A25')?.people).toBe(1);
    expect(rowMap.get('A25')?.total_paid).toBe(1000000);

    // GET 단건 및 목록 조회
    const getReq = makeReq({
      method: 'GET',
      url: 'http://localhost/api/v2/engines/withholding/filing?year_month=2026-01',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const listRes = await getFilings(getReq);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.count).toBe(1);
    expect(listBody.rows[0].id).toBe(filingId);

    const detReq = makeReq({
      method: 'GET',
      url: `http://localhost/api/v2/engines/withholding/filing/${filingId}`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const detRes = await getFilingDetail(detReq, { params: Promise.resolve({ id: filingId }) });
    expect(detRes.status).toBe(200);
    const detBody = await detRes.json();
    expect(detBody.data.id).toBe(filingId);
    expect(detBody.data.total_paid_krw).toBe(6099999);
  });

  it('2. 같은 멱등키 재요청 시 캐시된 결과 반환 및 DB 결과 1벌 유지', async () => {
    const fixedIdem = `idem-filing-${crypto.randomUUID()}`;
    const req1 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
      idemKey: fixedIdem,
    });
    const res1 = await runFiling(req1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const req2 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
      idemKey: fixedIdem,
    });
    const res2 = await runFiling(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.id).toBe(body1.id);

    const countRes = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.withholding_filing WHERE company_id = $1 AND period_month = '2026-01-01' AND status <> 'DISCARDED'`,
      [env.seed.companyAId]
    );
    expect(countRes.rows[0].cnt).toBe(1);
  });

  it('3. 권한 없는 멤버 요청 시 403 (쓰기 0)', async () => {
    const beforeCount = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.withholding_filing WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenNoPerm,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
    });
    const res = await runFiling(req);
    expect(res.status).toBe(403);

    const afterCount = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.withholding_filing WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    expect(afterCount.rows[0].cnt).toBe(beforeCount.rows[0].cnt);
  });

  it('4. 멀티테넌트: 타 회사(Company B) 데이터 혼입 차단 및 격리 검증', async () => {
    // Company B의 5천만원 급여가 Company A의 2026-01 집계(6,099,999)에 포함되지 않았음을 검증
    const getB = makeReq({
      method: 'GET',
      url: 'http://localhost/api/v2/engines/withholding/filing?year_month=2026-01',
      token: env.tokenB,
      companyId: env.seed.companyBId,
    });
    const resB = await getFilings(getB);
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();
    expect(bodyB.count).toBe(0); // Company B에서는 A의 신고서가 보이지 않음
  });

  it('5. 확정 또는 마감된 월 재실행 시 409 (쓰기 0)', async () => {
    // 5-1: 상태가 VALIDATED로 확정된 경우 409
    await env.adminClient.query(
      `UPDATE app.withholding_filing SET status = 'VALIDATED' WHERE id = $1`,
      [filingId]
    );
    const req1 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
    });
    const res1 = await runFiling(req1);
    expect(res1.status).toBe(409);

    // 5-2: 급여 모듈이 마감(LOCKED)된 경우 409
    await env.adminClient.query(`UPDATE app.withholding_filing SET status = 'DRAFT' WHERE id = $1`, [filingId]);
    await env.adminClient.query(
      `INSERT INTO app.module_closing_lock (id, company_id, module_type, lock_year_month, is_locked)
       VALUES (app.uuidv7(), $1, 'PAYROLL', '2026-01-01', true)`,
      [env.seed.companyAId]
    );
    const req2 = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-01' },
    });
    const res2 = await runFiling(req2);
    expect(res2.status).toBe(409);

    // 정리: 마감 락 해제
    await env.adminClient.query(
      `DELETE FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'PAYROLL' AND lock_year_month = '2026-01-01'`,
      [env.seed.companyAId]
    );
  });

  it('6. 병렬 run 2건 실행 시 결과 1벌 또는 409', async () => {
    const promises = [1, 2].map(() => {
      const req = makeReq({
        method: 'POST',
        url: 'http://localhost/api/v2/engines/withholding/filing/run',
        token: env.tokenA,
        companyId: env.seed.companyAId,
        body: { year_month: '2026-02' },
      });
      return runFiling(req);
    });
    const [r1, r2] = await Promise.all(promises);
    const statuses = [r1.status, r2.status];
    expect(statuses.includes(200)).toBe(true);
    for (const s of statuses) {
      expect([200, 409]).toContain(s);
    }
    const countRes = await env.adminClient.query(
      `SELECT count(*)::int as cnt FROM app.withholding_filing WHERE company_id = $1 AND period_month = '2026-02-01' AND status <> 'DISCARDED'`,
      [env.seed.companyAId]
    );
    expect(countRes.rows[0].cnt).toBe(1);
  });

  it('7. 변형 입력: 급여 데이터 없는 빈 월 실행 시 0건 결과 정상 생성', async () => {
    const req = makeReq({
      method: 'POST',
      url: 'http://localhost/api/v2/engines/withholding/filing/run',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { year_month: '2026-03' },
    });
    const res = await runFiling(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.people).toBe(0);
    expect(body.summary.total_paid).toBe(0);
    expect(body.summary.income_tax).toBe(0);
  });
});
