import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPool } from '../../src/server/db/pool';
import { withRequest } from '../../src/server/db/withRequest';
import {
  createAttendanceEnv, destroyAttendanceEnv, seedScenario, type AttendanceEnv, type Scenario,
} from './fixtures/pgr5_attendance_fixture';

const rule = (accrual: string) => JSON.stringify({ v: 1, unit: 'HOUR', accrual });

describe('PGR151 연차 발생 스키마 0073', () => {
  let env: AttendanceEnv;
  let branch2: string;
  beforeAll(async () => {
    env = await createAttendanceEnv();
    branch2 = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, 'BR_A2', '2지점')`,
      [branch2, env.seed.companyAId, env.seed.taxUnitAId]);
  });
  afterAll(async () => { await destroyAttendanceEnv(env); });

  const asA = <T>(fn: (c: PoolClient) => Promise<T>, branchId: string | null = null) =>
    withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId, branchId }, fn);
  const policy = async (companyId: string, code: string, accrualRule: string, o: { validTo?: string; branchId?: string } = {}) => {
    const r = await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
      VALUES ($1, $2, $3, $4, $4, $5::jsonb, '2000-01-01', $6) RETURNING id`,
    [crypto.randomUUID(), companyId, o.branchId ?? null, code, accrualRule, o.validTo ?? null]);
    return r.rows[0].id as string;
  };
  const ledger = async (s: Scenario, o: { units: string; type: string; source: string; sourceType?: string; reversalOf?: string; reason?: string | null }) => {
    const r = await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, reversal_of_id, idempotency_key, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, s.employee, s.policy, s.date, o.units, o.type, o.sourceType ?? 'LEAVE_REQUEST',
      o.source, o.reversalOf ?? null, crypto.randomUUID(), o.reason ?? null]);
    return r.rows[0].id as string;
  };

  it('법정 INSERT 가 v1 모양이 아니거나 valid_to·branch_id 가 있으면 23514, 옛 {} 정책은 지점·종료일이 있어도 된다', async () => {
    for (const bad of ['{"accrual":"STATUTORY_MONTHLY"}', '{"v":1,"unit":"DAY","accrual":"STATUTORY_MONTHLY"}',
      '{"v":2,"unit":"HOUR","accrual":"STATUTORY_MONTHLY"}', '{"v":1,"unit":"HOUR","accrual":"STATUTORY_MONTHLY","extra":true}']) {
      await expect(policy(env.seed.companyBId, `BAD_${crypto.randomUUID()}`, bad)).rejects.toMatchObject({ code: '23514' });
    }
    await expect(policy(env.seed.companyBId, 'BAD_TO', rule('STATUTORY_MONTHLY'), { validTo: '2030-12-31' })).rejects.toMatchObject({ code: '23514' });
    await expect(policy(env.seed.companyAId, 'BAD_BR', rule('STATUTORY_MONTHLY'), { branchId: env.seed.branchAId })).rejects.toMatchObject({ code: '23514' });
    await policy(env.seed.companyAId, 'LEGACY_BR', '{}', { validTo: '2030-12-31', branchId: env.seed.branchAId });
  });

  it('법정 정책은 회사·종류마다 하나 — 두 번째 INSERT 는 23505, 다른 종류·다른 회사는 된다', async () => {
    await policy(env.seed.companyAId, 'STATUTORY_ANNUAL', rule('STATUTORY_ANNUAL'));
    await expect(policy(env.seed.companyAId, 'STATUTORY_ANNUAL_2', rule('STATUTORY_ANNUAL'))).rejects.toMatchObject({ code: '23505' });
    await policy(env.seed.companyAId, 'STATUTORY_MONTHLY', rule('STATUTORY_MONTHLY'));
    await policy(env.seed.companyBId, 'STATUTORY_ANNUAL', rule('STATUTORY_ANNUAL'));
  });

  it('법정 행의 accrual_rule 변경·취소는 23514 이고 행은 그대로, 이름 변경은 된다, 옛 {} → 법정 변경도 23514', async () => {
    const id = (await env.admin.query(`SELECT id FROM app.leave_policy WHERE company_id = $1 AND code = 'STATUTORY_ANNUAL'`,
      [env.seed.companyAId])).rows[0].id as string;
    await expect(env.admin.query(`UPDATE app.leave_policy SET accrual_rule = '{}' WHERE id = $1`, [id])).rejects.toMatchObject({ code: '23514' });
    await expect(env.admin.query(`UPDATE app.leave_policy SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험'
      WHERE id = $1`, [id, env.seed.memberAId])).rejects.toMatchObject({ code: '23514' });
    const row = (await env.admin.query(`SELECT accrual_rule, cancelled_at FROM app.leave_policy WHERE id = $1`, [id])).rows[0];
    expect(row).toEqual({ accrual_rule: { v: 1, unit: 'HOUR', accrual: 'STATUTORY_ANNUAL' }, cancelled_at: null });
    await env.admin.query(`UPDATE app.leave_policy SET name = '연차' WHERE id = $1`, [id]);
    const legacy = await policy(env.seed.companyBId, `LEGACY_${crypto.randomUUID()}`, '{}');
    await expect(env.admin.query(`UPDATE app.leave_policy SET accrual_rule = $2::jsonb WHERE id = $1`,
      [legacy, rule('STATUTORY_MONTHLY')])).rejects.toMatchObject({ code: '23514' });
  });

  it('역분개는 원 행마다 한 번 — 두 번째는 23505', async () => {
    const s = await seedScenario(env, { date: '2026-04-01' });
    const use = await ledger(s, { units: '-8', type: 'USE', source: s.leave });
    await ledger(s, { units: '8', type: 'USE', source: s.leave, reversalOf: use });
    await expect(ledger(s, { units: '8', type: 'USE', source: s.leave, reversalOf: use })).rejects.toMatchObject({ code: '23505' });
  });

  it('비법정 게시 휴가: 역분개 없는 USE 가 있으면 UPDATE 는 POSTED_LEAVE_IMMUTABLE, 역분개 뒤에는 된다', async () => {
    const s = await seedScenario(env, { date: '2026-04-02' });
    const update = () => env.admin.query(`UPDATE app.leave_request SET units = '2' WHERE id = $1`, [s.leave]);
    await update();
    const use = await ledger(s, { units: '-2', type: 'USE', source: s.leave });
    await expect(update()).rejects.toMatchObject({ code: '23514', message: 'POSTED_LEAVE_IMMUTABLE' });
    await expect(asA(c => c.query(`UPDATE app.leave_request SET units = '3' WHERE id = $1`, [s.leave])))
      .rejects.toMatchObject({ code: '23514', message: 'POSTED_LEAVE_IMMUTABLE' });
    await ledger(s, { units: '2', type: 'USE', source: s.leave, reversalOf: use });
    await update();
    expect((await env.admin.query(`SELECT units FROM app.leave_request WHERE id = $1`, [s.leave])).rows[0].units).toBe('2.0000');
  });

  it('leave_period_closed: ATTENDANCE·PAYROLL 마감 월(다른 지점 행 포함)이면 true, 그 밖은 false, 요청 컨텍스트가 없으면 42501', async () => {
    const lock = (companyId: string, type: string, month: string, o: { locked?: boolean; branchId?: string } = {}) =>
      env.admin.query(`INSERT INTO app.module_closing_lock (id, company_id, branch_id, module_type, lock_year_month, is_locked)
        VALUES ($1, $2, $3, $4, $5, $6)`, [crypto.randomUUID(), companyId, o.branchId ?? null, type, month, o.locked ?? true]);
    await lock(env.seed.companyAId, 'ATTENDANCE', '2027-05-01');
    await lock(env.seed.companyAId, 'PAYROLL', '2027-07-01', { branchId: branch2 });
    await lock(env.seed.companyAId, 'ATTENDANCE', '2027-09-01', { locked: false });
    await lock(env.seed.companyAId, 'SALES', '2027-10-01');
    await lock(env.seed.companyBId, 'ATTENDANCE', '2027-11-01');
    const closed = (from: string, to: string) => asA(async c =>
      (await c.query('SELECT app.leave_period_closed($1::date, $2::date) AS v', [from, to])).rows[0].v, env.seed.branchAId);
    expect(await closed('2027-05-10', '2027-05-10')).toBe(true);
    expect(await closed('2027-04-30', '2027-05-01')).toBe(true);
    expect(await closed('2027-04-01', '2027-04-30')).toBe(false);
    expect(await closed('2027-07-15', '2027-07-15')).toBe(true);
    expect(await closed('2027-09-15', '2027-09-15')).toBe(false);
    expect(await closed('2027-10-15', '2027-10-15')).toBe(false);
    expect(await closed('2027-11-15', '2027-11-15')).toBe(false);
    const raw = await getPool().connect();
    try {
      await expect(raw.query(`SELECT app.leave_period_closed('2027-05-10', '2027-05-10')`)).rejects.toMatchObject({ code: '42501' });
    } finally {
      raw.release();
    }
  });

  it('부여 기록: 미취소 (직원·정책·부여일) 중복은 23505, 취소 뒤에는 다시 된다, 다른 지점 사용자·다른 회사는 0행, 0시간은 23514', async () => {
    const s = await seedScenario(env, { date: '2026-04-03', branchId: branch2 });
    const insert = (hours = 8) => asA(c => c.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id,
      leave_policy_id, basis, grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', '2026-02-01', '2026-12-31', $5)
      RETURNING id`, [env.seed.companyAId, branch2, s.employee, s.policy, hours]));
    const first = (await insert()).rows[0].id as string;
    await expect(insert()).rejects.toMatchObject({ code: '23505' });
    await expect(insert(0)).rejects.toMatchObject({ code: '23514' });
    const seen = async (user_id: string, companyId: string, branchId: string | null) => (await withRequest({ user_id, companyId, branchId },
      c => c.query('SELECT id FROM app.leave_entitlement_check WHERE id = $1', [first]))).rows.length;
    expect(await seen(env.seed.userAId, env.seed.companyAId, null)).toBe(1);
    expect(await seen(env.seed.userAId, env.seed.companyAId, env.seed.branchAId)).toBe(0);
    expect(await seen(env.seed.userBId, env.seed.companyBId, null)).toBe(0);
    await asA(c => c.query(`UPDATE app.leave_entitlement_check SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '정정'
      WHERE id = $1`, [first, env.seed.memberAId]));
    expect((await insert()).rows).toHaveLength(1);
  });

  it('ADJUST 사유가 null·빈칸·공백·501자면 23514, 1~500자는 되고, ADJUST 가 아니면 사유 없이 된다', async () => {
    const s = await seedScenario(env, { date: '2026-04-04' });
    const adjust = (reason: string | null) => ledger(s, { units: '8', type: 'ADJUST', source: crypto.randomUUID(), sourceType: 'HR_ADJUST', reason });
    for (const bad of [null, '', '   ', 'x'.repeat(501)]) await expect(adjust(bad)).rejects.toMatchObject({ code: '23514' });
    await adjust('입사 전 사용분');
    await adjust('x'.repeat(500));
    await ledger(s, { units: '8', type: 'ACCRUAL', source: crypto.randomUUID(), sourceType: 'ENTITLEMENT_CHECK' });
  });

  it('실행 주체 표: 자기 회사 upsert 는 되고 다른 회사 id INSERT 는 42501, 다른 회사 요청은 못 읽고 요청 컨텍스트 없는 연결(크론)만 모두 읽는다(PGR169 M5)', async () => {
    const upsert = `INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)
      ON CONFLICT (company_id) DO UPDATE SET actor_member_id = excluded.actor_member_id, updated_at = clock_timestamp()`;
    await asA(c => c.query(upsert, [env.seed.companyAId, env.seed.memberAId]));
    await asA(c => c.query(upsert, [env.seed.companyAId, env.seed.memberAId]));
    await expect(asA(c => c.query(`INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)`,
      [env.seed.companyBId, env.seed.memberAId]))).rejects.toMatchObject({ code: '42501' });
    const read = await withRequest({ user_id: env.seed.userBId, companyId: env.seed.companyBId },
      c => c.query('SELECT company_id FROM app.leave_accrual_route'));
    expect(read.rows).toEqual([]);
    expect((await asA(c => c.query('SELECT company_id FROM app.leave_accrual_route'))).rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);
    const cron = await getPool().query('SELECT company_id FROM app.leave_accrual_route');
    expect(cron.rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);
  });

  it('새 표 두 개는 FORCE RLS 이고 PUBLIC 은 leave_period_closed 를 실행할 수 없다', async () => {
    const rel = await env.admin.query(`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE oid IN ('app.leave_entitlement_check'::regclass, 'app.leave_accrual_route'::regclass) ORDER BY relname`);
    expect(rel.rows).toEqual([
      { relname: 'leave_accrual_route', relrowsecurity: true, relforcerowsecurity: true },
      { relname: 'leave_entitlement_check', relrowsecurity: true, relforcerowsecurity: true },
    ]);
    const fn = await env.admin.query(`SELECT has_function_privilege('public', 'app.leave_period_closed(date,date)', 'EXECUTE') AS v`);
    expect(fn.rows[0].v).toBe(false);
  });
});
