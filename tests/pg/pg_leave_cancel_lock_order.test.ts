import crypto from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { hrRequest } from './fixtures/w4_h_env';

const LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('attendance:' || $1::uuid::text, 0))";
const WAITING_SQL = `SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;

describe('PGR162 승인 휴가 취소는 근태 잠금을 행 잠금보다 먼저 잡는다', () => {
  let env: LeaveEnv;
  let monthly: string;

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    monthly = (await seedStatutoryPolicies(env)).monthly;
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('근태 잠금을 남이 쥔 동안 취소는 신청 행을 잠그지 않고 기다리고, 풀리면 200·역분개 1행', async () => {
    const emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    const id = (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, '2025-07-10', '2025-07-10', '8', 'SUBMITTED') RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, emp, monthly])).rows[0].id as string;
    const approve = await transitionResource(hrRequest(env, `r/leave-requests/${id}/transition`, { from: 'SUBMITTED', to: 'APPROVED' }),
      { params: Promise.resolve({ resource: 'leave-requests', id }) });
    expect(approve.status).toBe(200);
    const peer = new Client({ ...adminConfig, database: env.name });
    await peer.connect();
    try {
      await peer.query('BEGIN');
      await peer.query(LOCK_SQL, [env.seed.companyAId]);
      const pending = cancelResource(hrRequest(env, `r/leave-requests/${id}/cancel`, { reason: '잠금 순서' }),
        { params: Promise.resolve({ resource: 'leave-requests', id }) });
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        waiting = (await peer.query(WAITING_SQL)).rows[0].n as number;
      }
      expect(waiting).toBe(1);
      expect((await peer.query('SELECT id FROM app.leave_request WHERE id = $1 FOR UPDATE NOWAIT', [id])).rowCount).toBe(1);
      await peer.query('COMMIT');
      expect((await pending).status).toBe(200);
    } finally {
      await peer.query('ROLLBACK');
      await peer.end();
    }
    const rows = (await env.admin.query(`SELECT units::text AS units, reversal_of_id IS NOT NULL AS reversal
      FROM app.leave_ledger WHERE source_id = $1 ORDER BY created_at, id`, [id])).rows;
    expect(rows).toEqual([{ units: '-8.0000', reversal: false }, { units: '8.0000', reversal: true }]);
  });
});
