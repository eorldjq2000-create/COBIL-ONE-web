import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as payrollActions } from '../../src/app/api/v2/hr/payroll-actions/route';
import { POST as payrollRunPost } from '../../src/app/api/v2/engines/payroll/run/route';
import { POST as withholdingFilingRunPost } from '../../src/app/api/v2/engines/withholding/filing/run/route';
import { POST as yearEndRunPost } from '../../src/app/api/v2/engines/withholding/year-end/run/route';
import { GET as resourceGet } from '../../src/app/api/v2/r/[resource]/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';
import { createTestToken } from './fixtures/pgr3_0_fixture';

describe('W4 H payroll actions: real HTTP and isolated PostgreSQL', () => {
  let env: W4Env;
  let employeeId: string;
  let payRunId: string;
  let defId: string;

  beforeAll(async () => {
    env = await createW4Env();
    employeeId = randomUUID();
    payRunId = randomUUID();
    defId = randomUUID();

    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, $4, 'W4 Payroll Emp', '2025-01-01', 'ACTIVE')`,
      [employeeId, env.seed.companyAId, env.seed.branchAId, employeeId]
    );

    const compId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.pay_component (id, company_id, branch_id, code, name, component_type, taxable, formula, valid_from)
       VALUES ($1, $2, $3, $4, $4, 'EARNING', true, $5, '2026-01-01')`,
      [compId, env.seed.companyAId, env.seed.branchAId, `BASE_${employeeId}`,
        JSON.stringify({ kind: 'FIXED', amount_krw: '3000000', employee_id: employeeId })]
    );

    for (const type of ['PENSION', 'HEALTH', 'EMPLOYMENT']) {
      await env.admin.query(
        `INSERT INTO app.insurance_profile (company_id, branch_id, employee_id, insurance_type, acquired_on)
         VALUES ($1, $2, $3, $4, '2025-01-01')`,
        [env.seed.companyAId, env.seed.branchAId, employeeId, type]
      );
    }

    await env.admin.query(
      `INSERT INTO app.payroll_run (id, company_id, branch_id, document_no, period_start, period_end, formula_version, input_snapshot, status)
       VALUES ($1, $2, $3, $4, '2026-03-01', '2026-03-31', 'payroll-2026-v1', $5, 'DRAFT')`,
      [payRunId, env.seed.companyAId, env.seed.branchAId, payRunId, JSON.stringify({ employee_ids: [employeeId] })]
    );

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_PAY_W4', 1, 'PAY', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
  });

  afterAll(async () => { await destroyW4Env(env); });

  it('runs through calculate and review state transitions atomically', async () => {
    const key = randomUUID();
    const calcBody = { action: 'calculate', payroll_run_id: payRunId, row_version: 1 };
    const res1 = await payrollActions(hrRequest(env, 'hr/payroll-actions', calcBody, { key }));
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.status).toBe('CALCULATED');
    expect(body1.run_id).toBe(payRunId);

    const replay = await payrollActions(hrRequest(env, 'hr/payroll-actions', calcBody, { key }));
    expect(replay.status).toBe(200);

    const conflictKey = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'review', payroll_run_id: payRunId, row_version: 1 }, { key }));
    expect(conflictKey.status).toBe(409);

    const results = await env.admin.query(
      `SELECT id, gross_amount_krw, net_amount_krw FROM app.payroll_result WHERE payroll_run_id = $1`,
      [payRunId]
    );
    expect(results.rows.length).toBe(1);
    expect(Number(results.rows[0].gross_amount_krw)).toBe(3000000);

    const runRow = await env.admin.query(`SELECT row_version FROM app.payroll_run WHERE id = $1`, [payRunId]);
    const v2 = runRow.rows[0].row_version;

    const reviewRes = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'review', payroll_run_id: payRunId, row_version: v2 }));
    expect(reviewRes.status).toBe(200);
    const runCheck = await env.admin.query(`SELECT status FROM app.payroll_run WHERE id = $1`, [payRunId]);
    expect(runCheck.rows[0].status).toBe('REVIEWED');
  });

  it('requires approved instance for finalize and denies incomplete journal integration', async () => {
    const dummyApprId = randomUUID();
    const runRow = await env.admin.query(`SELECT row_version FROM app.payroll_run WHERE id = $1`, [payRunId]);
    const v = runRow.rows[0].row_version;

    const noAppr = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'finalize', payroll_run_id: payRunId, row_version: v, approval_instance_id: dummyApprId }));
    expect(noAppr.status).toBe(409);

    await env.admin.query(
      `INSERT INTO app.approval_instance (id, company_id, definition_id, document_id, document_type, status,
         requester_id, organization_snapshot, condition_snapshot, created_by, updated_by)
       VALUES ($1, $2, $3, $4, 'PAY', 'APPROVED', $5, '{}', '{}', $5, $5)`,
      [dummyApprId, env.seed.companyAId, defId, payRunId, env.seed.memberAId]
    );

    const withAppr = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'finalize', payroll_run_id: payRunId, row_version: v, approval_instance_id: dummyApprId }));
    expect(withAppr.status).toBe(503);
    const json = await withAppr.json();
    expect(json.error?.code).toBe('W4_PAYROLL_APPROVAL_JOURNAL_UNAVAILABLE');
  });

  it('denies closed month modification and rejects stale row version', async () => {
    const stale = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'review', payroll_run_id: payRunId, row_version: 999 }));
    expect(stale.status).toBe(409);

    const lockId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.module_closing_lock (id, company_id, branch_id, module_type, lock_year_month, is_locked)
       VALUES ($1, $2, $3, 'PAYROLL', '2026-03-01', true)`,
      [lockId, env.seed.companyAId, env.seed.branchAId]
    );

    const closed = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'calculate', payroll_run_id: payRunId, row_version: 1 }));
    expect(closed.status).toBe(409);

    await env.admin.query(`DELETE FROM app.module_closing_lock WHERE id = $1`, [lockId]);
  });

  it('denies AAL1 and cross-tenant access', async () => {
    const aal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    const aal1Res = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'calculate', payroll_run_id: payRunId, row_version: 1 }, { token: aal1 }));
    expect(aal1Res.status).toBe(403);

    const denied = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'calculate', payroll_run_id: payRunId, row_version: 1 }, { token: env.deniedToken }));
    expect(denied.status).toBe(403);

    const crossTenant = await payrollActions(hrRequest(env, 'hr/payroll-actions',
      { action: 'calculate', payroll_run_id: payRunId, row_version: 1 }, { token: env.tokenB }));
    expect(crossTenant.status).toBe(403);
  });

  it('should execute payroll calculation via /api/v2/engines/payroll/run and finalize withholding', async () => {
    const engineRunId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.payroll_run (id, company_id, branch_id, document_no, period_start, period_end, formula_version, input_snapshot, status)
       VALUES ($1, $2, $3, $4, '2026-04-01', '2026-04-30', 'payroll-2026-v1', $5, 'DRAFT')`,
      [engineRunId, env.seed.companyAId, env.seed.branchAId, engineRunId, JSON.stringify({ employee_ids: [employeeId] })]
    );

    const payrollRunReq = hrRequest(env, 'engines/payroll/run', { payroll_run_id: engineRunId });
    const payrollRunRes = await payrollRunPost(payrollRunReq);
    expect(payrollRunRes.status).toBe(200);

    const withholdingReq = hrRequest(env, 'engines/withholding/filing/run', { year_month: '2026-04' });
    const withholdingRes = await withholdingFilingRunPost(withholdingReq);
    expect(withholdingRes.status).toBe(200);

    const insReq = hrRequest(env, 'r/insurance-profiles', undefined, { method: 'GET' });
    const insuranceListRes = await resourceGet(insReq, { params: Promise.resolve({ resource: 'insurance-profiles' }) });
    expect(insuranceListRes.status).toBe(200);

    const yearEndRunReq = hrRequest(env, 'engines/withholding/year-end/run', { tax_year: 2026 });
    const yearEndRunRes = await yearEndRunPost(yearEndRunReq);
    expect(yearEndRunRes.status).toBe(200);
  });
});
