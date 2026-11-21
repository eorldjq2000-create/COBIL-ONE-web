import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';
import { seedEmployee } from './fixtures/w4_h_seed';

describe('W4 H attendance, leave and contracts: HTTP endpoints', () => {
  let env: W4Env;
  let employeeId: string;
  let policyId: string;
  let projectId: string;
  let taskId: string;

  beforeAll(async () => {
    env = await createW4Env();
    employeeId = await seedEmployee(env);
    policyId = randomUUID();
    projectId = randomUUID();
    taskId = randomUUID();

    await env.admin.query(
      `INSERT INTO app.leave_policy (id, company_id, code, name, accrual_rule, valid_from)
       VALUES ($1, $2, $3, '연차 정책', '{}', '2020-01-01')`,
      [policyId, env.seed.companyAId, `LP_${policyId.slice(0, 8)}`]
    );

    await env.admin.query(
      `INSERT INTO app.project (id, company_id, branch_id, project_code, name, starts_on, status)
       VALUES ($1, $2, $3, $4, 'WBS 프로젝트', '2026-01-01', 'ACTIVE')`,
      [projectId, env.seed.companyAId, env.seed.branchAId, `PRJ_${projectId.slice(0, 8)}`]
    );

    await env.admin.query(
      `INSERT INTO app.project_task (id, company_id, branch_id, project_id, title, planned_minutes, status)
       VALUES ($1, $2, $3, $4, '현장 검수 과제', 120, 'TODO')`,
      [taskId, env.seed.companyAId, env.seed.branchAId, projectId]
    );
  });

  afterAll(async () => {
    await destroyW4Env(env);
  });

  it('should block generic leave create (405), submit a seeded draft, and log WBS timesheet via /api/v2/r/timesheets', async () => {
    const leaveRes = await createResource(
      hrRequest(env, 'r/leave-requests', {
        employee_id: employeeId,
        leave_policy_id: policyId,
        starts_on: '2026-11-10',
        ends_on: '2026-11-12',
        units: '3.0000',
      }, { branch: env.seed.branchAId }),
      { params: Promise.resolve({ resource: 'leave-requests' }) }
    );
    expect(leaveRes.status).toBe(405);

    const leaveData = (await env.admin.query(
      `INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
       VALUES ($1, $2, $3, $4, $5, '2026-11-10', '2026-11-12', 3, 'DRAFT') RETURNING id`,
      [env.seed.companyAId, env.seed.branchAId, `LR-SEED-${randomUUID()}`, employeeId, policyId])).rows[0] as { id: string };
    const transitionRes = await transitionResource(
      hrRequest(env, `r/leave-requests/${leaveData.id}/transition`, {
        from: 'DRAFT',
        to: 'SUBMITTED',
      }, { branch: env.seed.branchAId }),
      { params: Promise.resolve({ resource: 'leave-requests', id: leaveData.id }) }
    );
    expect(transitionRes.status).toBe(200);

    const contractRes = await createResource(
      hrRequest(env, 'r/employment-contracts', {
        employee_id: employeeId,
        starts_on: '2026-11-01',
        ends_on: '2027-10-31',
        contract_type: 'REGULAR',
      }, { branch: env.seed.branchAId }),
      { params: Promise.resolve({ resource: 'employment-contracts' }) }
    );
    expect(contractRes.status).toBe(201);

    const timesheetRes = await createResource(
      hrRequest(env, 'r/timesheets', {
        member_id: env.seed.memberAId,
        project_id: projectId,
        project_task_id: taskId,
        work_date: '2026-11-10',
        minutes: 60,
      }, { branch: env.seed.branchAId }),
      { params: Promise.resolve({ resource: 'timesheets' }) }
    );
    expect(timesheetRes.status).toBe(201);
  });
});
