import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getSettings, PUT as putSettings } from '../../src/app/api/v2/hr/leave-accrual/settings/route';
import { POST as postAdjust } from '../../src/app/api/v2/hr/leave-adjustments/route';
import { saveLeaveSettings, type LeaveSettingsInput } from '../../src/server/hr/leave/saveSettings';
import type { StatutoryPolicies } from '../../src/server/hr/leave/settings';
import { todayKst } from '../../src/server/time/kstDate';
import { initDefaultResources } from '../../src/server/resources';
import { createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, type LeaveEnv } from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

const ON = '2000-01-01';

describe('PGR156 연차 방식 설정·조정', () => {
  let env: LeaveEnv;
  let emp: string;
  let mine: string;
  let other: string;
  let polA: StatutoryPolicies;
  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    const branch2 = await seedBranch(env, 'BR_F2');
    emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    mine = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberAId });
    other = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', branchId: branch2 });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const code = async (res: Response) => (await res.json()).error?.code;
  const counts = async () => (await env.admin.query(`SELECT
    (SELECT count(*) FROM app.company_setting WHERE setting_key IN ('hr.leave_accrual', 'hr.attendance_basis'))::int AS settings,
    (SELECT count(*) FROM app.leave_policy)::int AS policies, (SELECT count(*) FROM app.leave_accrual_route)::int AS routes,
    (SELECT count(*) FROM app.leave_ledger)::int AS ledger, (SELECT count(*) FROM app.leave_entitlement_check)::int AS checks,
    (SELECT count(*) FROM app.leave_request)::int AS requests`)).rows[0];
  type As = { token?: string; company?: string; branch?: string; key?: string };
  const put = (body: unknown, o: As = {}) => putSettings(hrRequest(env, 'hr/leave-accrual/settings', body, { method: 'PUT', ...o }));
  const get = (o: As = {}) => getSettings(hrRequest(env, 'hr/leave-accrual/settings', undefined, o));
  const save = (input: LeaveSettingsInput, effectiveFrom?: string) =>
    inRequest(env, (c) => saveLeaveSettings(c, env.seed.companyAId, env.seed.memberAId, input, effectiveFrom));
  const adjust = (body: unknown, o: As = {}) => postAdjust(hrRequest(env, 'hr/leave-adjustments', body, o));
  const ok = () => ({ employee_id: emp, accrual: 'STATUTORY_MONTHLY', event_date: '2025-06-01', hours: 8, reason: '시험 조정' });

  it('설정 PUT 거부: manage 없으면 403, 본문 틀리면 400 — 쓰기 0', async () => {
    const before = await counts();
    expect(before).toMatchObject({ settings: 0, routes: 0 });
    expect((await put({ mode: 'OFF' }, { token: env.deniedToken })).status).toBe(403);
    for (const bad of [{ mode: 'BAD' }, { mode: 'OFF', foo: 1 }, { mode: 'OFF', attendance_basis: 'NONE' }]) {
      expect((await put(bad)).status).toBe(400);
    }
    expect(await counts()).toEqual(before);
  });

  it('OFF 회사 B: basis 만 바꾸면 설정 행·route 가 생기고, 같은 키 재요청은 쓰지 않고, 같은 날 두 번이면 마지막 값', async () => {
    const b = { token: env.tokenB, company: env.seed.companyBId };
    const before = await counts();
    const k1 = crypto.randomUUID();
    const first = await put({ mode: 'OFF', attendance_basis: 'PUNCH' }, { ...b, key: k1 });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ mode: 'OFF', attendance_basis: 'PUNCH', route_actor_member_id: env.seed.memberBId });
    expect((await put({ mode: 'OFF', attendance_basis: 'EXCEPTION' }, b)).status).toBe(200);
    expect((await put({ mode: 'OFF', attendance_basis: 'PUNCH' }, { ...b, key: k1 })).status).toBe(200);
    expect(await counts()).toEqual({ ...before, settings: before.settings + 2, routes: before.routes + 1 });
    const got = await (await get(b)).json();
    expect(got).toMatchObject({ mode: 'OFF', attendance_basis: 'EXCEPTION', locked: false, policies: { annual: null, monthly: null } });
    expect(got.basis_history.map((h: { basis: string }) => h.basis)).toEqual(['PUNCH', 'EXCEPTION']);
    expect(got.basis_history[0].from).toBe(got.basis_history[1].from);
  });

  it('판정 켜짐(주입) HIRE_DATE 저장: 설정 1행·법정 정책 2행·route 1행, 다시 저장해도 그대로, GET 은 read 권한', async () => {
    const before = await counts();
    const view = await save({ mode: 'HIRE_DATE' }, ON);
    expect(view).toMatchObject({ mode: 'HIRE_DATE', attendance_basis: 'EXCEPTION', started_on: ON, locked: false, route_actor_member_id: env.seed.memberAId });
    const after = { ...before, settings: before.settings + 1, policies: before.policies + 2, routes: before.routes + 1 };
    expect(await counts()).toEqual(after);
    await save({ mode: 'HIRE_DATE' }, ON);
    expect(await counts()).toEqual(after);
    polA = view.policies;
    const rows = await env.admin.query(`SELECT code, name, branch_id, to_char(valid_from, 'YYYY-MM-DD') AS valid_from, valid_to, accrual_rule
      FROM app.leave_policy WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY code`, [env.seed.companyAId, [polA.annual, polA.monthly]]);
    expect(rows.rows).toEqual(['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY'].map((accrual, i) => ({ code: accrual, name: ['연차', '월차'][i],
      branch_id: null, valid_from: '2000-01-01', valid_to: null, accrual_rule: { v: 1, unit: 'HOUR', accrual } })));
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ mode: 'HIRE_DATE', policies: polA, route_actor_member_id: env.seed.memberAId });
    expect((await get({ token: env.deniedToken })).status).toBe(403);
    expect((await getSettings(hrRequest(env, 'hr/leave-accrual/settings?foo=1', undefined))).status).toBe(400);
  });

  it('조정 거부 — 모두 원장 그대로: 본문 400, 본인 대상 403, create 없음 403, 다른 지점 직원 404, 창 밖 409', async () => {
    const before = (await counts()).ledger;
    const bads: Record<string, unknown>[] = [{ reason: undefined }, { reason: '   ' }, { reason: 'x'.repeat(501) }, { hours: 0 },
      { hours: 2001 }, { hours: -2001 }, { hours: 1.5 }, { accrual: 'LEGACY' }, { event_date: '2025-02-30' }, { branch_id: env.seed.branchAId }];
    for (const bad of bads) expect((await adjust({ ...ok(), ...bad })).status).toBe(400);
    const own = await adjust({ ...ok(), employee_id: mine });
    expect([own.status, await code(own)]).toEqual([403, 'LEAVE_ADJUST_SELF_FORBIDDEN']);
    const branchOnly: As = { token: env.deniedToken, branch: env.seed.branchAId };
    const denied = await adjust(ok(), branchOnly);
    expect([denied.status, await code(denied)]).toEqual([403, 'FORBIDDEN']);
    await env.admin.query(`INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id,
      valid_from) VALUES ($1, $2, $3, 'create', 'leave_ledger', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const hidden = await adjust({ ...ok(), employee_id: other }, branchOnly);
    expect([hidden.status, await code(hidden)]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    for (const [accrual, eventDate] of [['STATUTORY_MONTHLY', '2027-01-01'], ['STATUTORY_ANNUAL', '2025-06-01']]) {
      const res = await adjust({ ...ok(), accrual, event_date: eventDate });
      expect([res.status, await code(res)]).toEqual([409, 'LEAVE_ADJUST_OUTSIDE_PERIOD']);
    }
    expect((await counts()).ledger).toBe(before);
  });

  it('조정 성공: +8·−4 가 HR_ADJUST 행 둘(직원 지점·사유·요청 키), 같은 키 재요청은 1행, OFF 회사는 409 LEAVE_ACCRUAL_OFF', async () => {
    const k = crypto.randomUUID();
    const plus = await adjust(ok(), { key: k });
    expect(plus.status).toBe(201);
    expect(await plus.json()).toMatchObject({
      employee_id: emp, leave_policy_id: polA.monthly, event_date: '2025-06-01', hours: 8, reason: '시험 조정' });
    expect((await adjust(ok(), { key: k })).status).toBe(201);
    expect((await adjust({ ...ok(), hours: -4, reason: '  시험 차감  ' })).status).toBe(201);
    const rows = await env.admin.query(`SELECT units::text AS units, branch_id, leave_policy_id, source_type, reason,
      idempotency_key = 'adjust:' || source_id::text AS keyed FROM app.leave_ledger
      WHERE company_id = $1 AND employee_id = $2 AND event_type = 'ADJUST' ORDER BY units DESC`, [env.seed.companyAId, emp]);
    const row = { branch_id: env.seed.branchAId, leave_policy_id: polA.monthly, source_type: 'HR_ADJUST', keyed: true };
    expect(rows.rows).toEqual([{ ...row, units: '8.0000', reason: '시험 조정' }, { ...row, units: '-4.0000', reason: '시험 차감' }]);
    const empB = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId });
    const before = (await counts()).ledger;
    const off = await adjust({ ...ok(), employee_id: empB }, { token: env.tokenB, company: env.seed.companyBId });
    expect([off.status, await code(off)]).toEqual([409, 'LEAVE_ACCRUAL_OFF']);
    expect((await counts()).ledger).toBe(before);
  });

  it('원장 행이 생긴 회사: mode 변경(OFF 포함)은 409 LEAVE_MODE_LOCKED·쓰기 0, basis 만 바꾸면 된다', async () => {
    const before = await counts();
    const res = await put({ mode: 'OFF' });
    expect([res.status, await code(res)]).toEqual([409, 'LEAVE_MODE_LOCKED']);
    await expect(save({ mode: 'FISCAL_JAN1' }, ON)).rejects.toMatchObject({ status: 409, code: 'LEAVE_MODE_LOCKED' });
    expect(await counts()).toEqual(before);
    expect(await save({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH' }, ON))
      .toMatchObject({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH', locked: true });
    expect(await counts()).toEqual({ ...before, settings: before.settings + 1 });
  });

  it('회사 B 처음 켜기: started_on 은 켠 날(KST), 껐다 다시 켜도 첫 날 그대로, 켤 때마다 설정 1행', async () => {
    const b = { token: env.tokenB, company: env.seed.companyBId };
    const before = await counts();
    const on = await put({ mode: 'HIRE_DATE' }, { ...b, key: crypto.randomUUID() });
    expect(on.status).toBe(200);
    expect(await on.json()).toMatchObject({ mode: 'HIRE_DATE', started_on: todayKst() });
    expect((await put({ mode: 'OFF' }, { ...b, key: crypto.randomUUID() })).status).toBe(200);
    const again = await put({ mode: 'FISCAL_JAN1' }, { ...b, key: crypto.randomUUID() });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ mode: 'FISCAL_JAN1', started_on: todayKst() });
    expect((await counts()).settings).toBe(before.settings + 3);
  });
});
