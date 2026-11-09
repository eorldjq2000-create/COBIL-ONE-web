import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as employees } from '../../src/app/api/v2/hr/employees/route';
import { POST as contracts } from '../../src/app/api/v2/hr/contracts/route';
import { POST as evaluation } from '../../src/app/api/v2/hr/evaluation/route';
import { POST as insurance } from '../../src/app/api/v2/hr/insurance/route';
import { POST as withholding } from '../../src/app/api/v2/hr/withholding-actions/route';
import { employeeTarget } from '../../src/server/import/targets/employee';
import { withRequest } from '../../src/server/db/withRequest';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';
import { seedEmployee } from './fixtures/w4_h_seed';

describe('W4 H people: employee import, contracts, MBO evaluation and filing actions', () => {
  let env: W4Env;
  let employeeId: string;
  let cycleId: string;

  beforeAll(async () => {
    env = await createW4Env();
    employeeId = await seedEmployee(env);
    cycleId = randomUUID();

    await env.admin.query(
      `INSERT INTO app.evaluation_cycle (id, company_id, branch_id, name, starts_on, ends_on, status)
       VALUES ($1, $2, $3, '2026 H1 Cycle', '2026-01-01', '2026-06-30', 'ACTIVE')`,
      [cycleId, env.seed.companyAId, env.seed.branchAId]
    );
  });

  afterAll(async () => { await destroyW4Env(env); });

  it('validates, inserts and cancels employee records via import target', async () => {
    const valid = { employee_no: 'IMP-001', name: 'Imported Emp', hired_on: '2026-01-01' };
    const invalid = { employee_no: 'IMP-002', name: 'Bad Date', hired_on: '2026-05-01', terminated_on: '2026-04-01' };

    expect(await employeeTarget.validateRow!(env.admin, env.seed.companyAId, valid, {})).toEqual([]);
    const errs = await employeeTarget.validateRow!(env.admin, env.seed.companyAId, invalid, {});
    expect(errs).toContain('INVALID_TERMINATION_DATE');

    const insertedId = await withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId },
      client => employeeTarget.insert(client, env.seed.companyAId, env.seed.memberAId, valid));
    expect(insertedId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    const check = await env.admin.query(`SELECT status FROM app.employee WHERE id = $1`, [insertedId]);
    expect(check.rows[0].status).toBe('ONBOARDING');

    await employeeTarget.cancel(env.admin, env.seed.companyAId, env.seed.memberAId, insertedId, 'Import error');
    const cancelled = await env.admin.query(`SELECT cancelled_at FROM app.employee WHERE id = $1`, [insertedId]);
    expect(cancelled.rows[0].cancelled_at).not.toBeNull();
  });

  it('denies invitation and organizational seat expansion without B/C membership join', async () => {
    const invite = await employees(hrRequest(env, 'hr/employees', {
      action: 'invite', id: employeeId, row_version: 1, email: 'invite@example.com', role_id: randomUUID(),
    }));
    expect(invite.status).toBe(503);
    const json = await invite.json();
    expect(json.error?.code).toBe('W4_MEMBERSHIP_SEATS_UNAVAILABLE');

    const org = await employees(hrRequest(env, 'hr/employees', {
      action: 'set-organization', id: employeeId, row_version: 1, org_unit_id: randomUUID(),
    }));
    expect(org.status).toBe(503);
  });

  it('enforces contract dates, detects overlaps and halts unjoined signature files', async () => {
    const body = {
      action: 'create',
      contract: { employee_id: employeeId, starts_on: '2026-01-01', ends_on: '2026-12-31', contract_type: 'FULL_TIME' },
    };
    const res = await contracts(hrRequest(env, 'hr/contracts', body));
    expect(res.status).toBe(200);
    const contract = await res.json();
    expect(contract.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(contract.row_version).toBe('1');
    expect(contract.status).toBe('ACTIVE');

    const overlap = await contracts(hrRequest(env, 'hr/contracts', body));
    expect(overlap.status).toBe(409);

    const sign = await contracts(hrRequest(env, 'hr/contracts', {
      action: 'sign', id: contract.id, row_version: 1, signature_file_id: randomUUID(),
    }));
    expect(sign.status).toBe(503);
    const signJson = await sign.json();
    expect(signJson.error?.code).toBe('W4_CONTRACT_SIGNATURE_FILES_UNAVAILABLE');

    const cancel = await contracts(hrRequest(env, 'hr/contracts', {
      action: 'cancel', id: contract.id, row_version: 1, reason: 'Agreement changed',
    }));
    expect(cancel.status).toBe(200);
  });

  it('validates MBO weight sum of 10000 bps and advances evaluation state', async () => {
    const badWeight = await evaluation(hrRequest(env, 'hr/evaluation', {
      action: 'create', cycle_id: cycleId, employee_id: employeeId,
      items: [{ code: 'MBO1', weight_bps: 5000, score: '90' }],
    }));
    expect(badWeight.status).toBe(400);

    const create = await evaluation(hrRequest(env, 'hr/evaluation', {
      action: 'create', cycle_id: cycleId, employee_id: employeeId,
      items: [
        { code: 'MBO1', weight_bps: 6000, score: '90.5' },
        { code: 'MBO2', weight_bps: 4000, score: '85.0' },
      ],
    }));
    expect(create.status).toBe(200);
    const evalData = await create.json();
    expect(evalData.status).toBe('DRAFT');

    const evalRow = await env.admin.query(`SELECT row_version FROM app.evaluation WHERE id = $1`, [evalData.id]);
    const v1 = evalRow.rows[0].row_version;

    const submit = await evaluation(hrRequest(env, 'hr/evaluation', {
      action: 'submit', id: evalData.id, row_version: v1,
    }));
    expect(submit.status).toBe(200);
    expect((await submit.json()).status).toBe('IN_REVIEW');

    const evalRow2 = await env.admin.query(`SELECT row_version FROM app.evaluation WHERE id = $1`, [evalData.id]);
    const v2 = evalRow2.rows[0].row_version;

    const finalize = await evaluation(hrRequest(env, 'hr/evaluation', {
      action: 'finalize', id: evalData.id, row_version: v2,
    }));
    expect(finalize.status).toBe(200);
    expect((await finalize.json()).status).toBe('FINALIZED');
  });

  it('tests insurance and withholding filing confirm/cancel behavior', async () => {
    const eventId = randomUUID();
    const profId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.insurance_profile (id, company_id, branch_id, employee_id, insurance_type, acquired_on, status)
       VALUES ($1, $2, $3, $4, 'HEALTH', '2026-01-01', 'ACTIVE')`,
      [profId, env.seed.companyAId, env.seed.branchAId, employeeId]
    );
    await env.admin.query(
      `INSERT INTO app.insurance_event (id, company_id, branch_id, insurance_profile_id, event_type, event_date, payload_snapshot, status)
       VALUES ($1, $2, $3, $4, 'ACQUIRE', '2026-01-01', '{}', 'PENDING')`,
      [eventId, env.seed.companyAId, env.seed.branchAId, profId]
    );

    const insConfirm = await insurance(hrRequest(env, 'hr/insurance', {
      action: 'confirm', id: eventId, row_version: 1, file_id: randomUUID(),
    }));
    expect(insConfirm.status).toBe(503);

    const filingId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.withholding_filing (id, company_id, branch_id, document_no, period_month, input_snapshot, result_snapshot, status)
       VALUES ($1::uuid, $2, $3, $4, '2026-10-01', '{}', '{}', 'DRAFT')`,
      [filingId, env.seed.companyAId, env.seed.branchAId, filingId]
    );

    const withConfirm = await withholding(hrRequest(env, 'hr/withholding-actions', {
      action: 'confirm', kind: 'filing', id: filingId, row_version: 1, file_id: randomUUID(),
    }));
    expect(withConfirm.status).toBe(503);

    const withCancel = await withholding(hrRequest(env, 'hr/withholding-actions', {
      action: 'cancel', kind: 'filing', id: filingId, row_version: 1, reason: 'Duplicate filing draft',
    }));
    expect(withCancel.status).toBe(200);
    const checkFiling = await env.admin.query(`SELECT cancelled_at FROM app.withholding_filing WHERE id = $1`, [filingId]);
    expect(checkFiling.rows[0].cancelled_at).not.toBeNull();
  });
});
