---
intent: "PGR156-LVF: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 F)의 방식 설정 GET/PUT 과 HR 조정 POST 를 만든다 — 판정 꺼짐이면 켜기 409 ATTENDANCE_RULE_REQUIRED(쓰기 0), 원장 행이 생기면 방식 잠금 409 LEAVE_MODE_LOCKED, 켜면 법정 정책 2개·실행 계정 route 를 만든다. 조정은 사유 1~500자·정수 시간·본인 대상 금지·직원 지점 권한·정책 창 안 날짜만 ADJUST 1행"
risk: high
owns:
  - src/server/hr/leave/saveSettings.ts
  - src/server/hr/leave/adjust.ts
  - src/app/api/v2/hr/leave-accrual/settings/route.ts
  - src/app/api/v2/hr/leave-adjustments/route.ts
  - tests/pg/pg_leave_settings_adjust.test.ts
  - REPORT_PGR156-LVF.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 73d2e395 + lane/pgr157-lint 152ef1a8, 11-20). 전제: 조각 A(PGR151 0073, 병합 17bee457)와 조각 C(PGR153, 커밋 6591ef9a)와 PGR157-LINT(시험 준비 RequestAs 키 userId 를 user_id 로, lane/pgr157-lint)가 병합된 뒤 디스패치한다 — 레인 기준 해시는 클로드가 정한다. 새 코드에 eslint no-restricted-syntax 식별자(userId·companyCode·createdAt·updatedAt·isDeleted, eslint.config.mjs:41-63)를 쓰지 않는다 — npm run lint 는 경고 총합 상한(scripts/harness/lint-flat.mjs:8 MAX_WARNINGS 220)을 본다. 설정 값 모양 settings.ts(C):19-20(mode 행 {mode}, basis 행 {basis}), 값 없으면 OFF·EXCEPTION(:75-91), 키 :8-9, STATUTORY_POLICY_VALID_FROM :11, statutoryRule :15, readStatutoryPolicies 는 accrual_rule 일치로 찾음(:55-60), locked 는 법정 정책 원장 행 존재(:64-73, withCompanyWide). manage_company_setting(text, uuid, text, jsonb, uuid default null) 0002_hardening.sql:165-200(SET 은 effective_from = clock_timestamp() 로 INSERT, 정의자 안에서 manage·admin·* company_setting 재검사). cobil_app 은 company_setting SELECT 만(0001_init.sql:4307), leave_ledger·leave_policy·leave_accrual_route 는 INSERT 가능(0001:4314-4322, 0073:100). leave_accrual_route 0073:84-100(company_id pk, actor_member_id, updated_at, insert·update 는 current_company_id 일치). leave_policy 0001:2013-2022(id 기본값 uuidv7, unique(company_id, code, valid_from)), 법정 모양 CHECK·회사마다 하나 0073:4-10. leave_ledger 0001:2038-2051(source_id not null, unique(company_id, idempotency_key)), reason CHECK 0073:28-31. app.current_request_id() 0001:3445(grant :4338). begin_request 는 member id·auth user id 둘 다 받는다(0031_branch_scope.sql:95-111) — route.actor_member_id 에 ctx.memberId 를 넣는 것이 subscription_renewal_route 와 같다(src/server/billing/autopay/billingKeys.ts:87-95). lockAttendance·requirePermission·uuid·date·text src/server/hr/w4/schema.ts:7-13·52-61, hrRoute :87. defineRoute: PUT 도 쓰기라 Idempotency-Key 필요·같은 키 재요청은 저장된 응답(src/server/http/defineRoute.ts:39-41·120-133), action·resourceType can() 실패 403 FORBIDDEN(:93-101), HttpError 는 그 status·code(:166-169). LeaveEmployee 에 member_id 가 없다(employees.ts(C):5-13) — 본인 대상 확인은 employee 표를 따로 읽는다. leaveWindows·employeeGrants·LeaveWindow grants.ts(C):9·19·25. 판정 시행일 상수 src/lib/hr/leaveAttendanceRate.ts:7 '9999-12-31'. PG 시험은 COBIL_TEST_GRANT_ALL_MODULES=1(vitest.pg.config.mts:17) 이라 H 모듈 켜짐. 시드 권한 tests/pg/fixtures/seed.ts:70-95, hrRequest tests/pg/fixtures/w4_h_env.ts:12-20(method·key 옵션)."
tests_checked:
  - "src/server/modules/routeModuleMap.test.ts — v2 route.ts 를 전부 모아 해석한다(routeModuleMap.ts:31 hr 접두사). 새 hr 라우트 두 개 확인용으로 verify 에 넣음(고치지 않음)"
  - "tests/pg/pg_leave_read.test.ts·pg_leave_accrual_schema.test.ts·src/server/hr/leave/grants.test.ts — 앞 조각 회귀(verify 에 넣음, 고치지 않음). readLeaveSettings·locked 를 읽기만 한다"
  - "src/app/api/v2/operations/settings/route.ts·src/server/operations/w4/settings.ts — 손대지 않는다(SPEC §3 버린 안). 그 시험도 영향 없음(확인만)"
verify: npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR156-LVF — 연차 방식 설정 GET/PUT·HR 조정 POST

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §3(설정 PUT 0~5)·§7(조정·권한)·§8 F·§9 F. 사장님 승인 11-20 21:50(SPEC §10-1 "딱 법만큼만").
i18n: 화면 문구(t())를 만들지 않는다 — 해당 없음. 오류 메시지는 서버 응답 문자열이다.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_settings_adjust.test.ts

아래를 그대로 만든다. §2~§4 가 없으므로 import 에서 빨갛다. 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다. 시험 순서를 바꾸지 않는다(3번이 회사 A 를 HIRE_DATE 로, 4번이 userNoPerm 에 권한을, 5번이 원장 행을 만든다).

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getSettings, PUT as putSettings } from '../../src/app/api/v2/hr/leave-accrual/settings/route';
import { POST as postAdjust } from '../../src/app/api/v2/hr/leave-adjustments/route';
import { saveLeaveSettings, type LeaveSettingsInput } from '../../src/server/hr/leave/saveSettings';
import type { StatutoryPolicies } from '../../src/server/hr/leave/settings';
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

  it('설정 PUT 거부: manage 없으면 403, 본문 틀리면 400, 판정 꺼짐이면 켜기 409 ATTENDANCE_RULE_REQUIRED — 쓰기 0', async () => {
    const before = await counts();
    expect(before).toMatchObject({ settings: 0, routes: 0 });
    expect((await put({ mode: 'OFF' }, { token: env.deniedToken })).status).toBe(403);
    for (const bad of [{ mode: 'BAD' }, { mode: 'OFF', foo: 1 }, { mode: 'OFF', attendance_basis: 'NONE' }]) {
      expect((await put(bad)).status).toBe(400);
    }
    for (const mode of ['HIRE_DATE', 'FISCAL_JAN1']) {
      const res = await put({ mode, attendance_basis: 'PUNCH' });
      expect([res.status, await code(res)]).toEqual([409, 'ATTENDANCE_RULE_REQUIRED']);
    }
    await expect(save({ mode: 'HIRE_DATE' })).rejects.toMatchObject({ status: 409, code: 'ATTENDANCE_RULE_REQUIRED' });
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
    expect(view).toMatchObject({ mode: 'HIRE_DATE', attendance_basis: 'EXCEPTION', locked: false, route_actor_member_id: env.seed.memberAId });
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
});
```

### §2 새 파일 src/server/hr/leave/saveSettings.ts

```ts
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
import { HttpError } from '@/server/http/errors';
import { lockAttendance } from '@/server/hr/w4/schema';
import {
  ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY, STATUTORY_POLICY_VALID_FROM, readLeaveSettings, statutoryRule,
  type LeaveSettings, type StatutoryAccrual,
} from './settings';

export const leaveSettingsInput = z.object({
  mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']),
  attendance_basis: z.enum(['PUNCH', 'EXCEPTION']).optional(),
}).strict();
export type LeaveSettingsInput = z.infer<typeof leaveSettingsInput>;
export type LeaveSettingsView = LeaveSettings & { route_actor_member_id: string | null };

const STATUTORY_NAMES: Record<StatutoryAccrual, string> = { STATUTORY_ANNUAL: '연차', STATUTORY_MONTHLY: '월차' };

export async function readLeaveSettingsView(client: PoolClient, companyId: string): Promise<LeaveSettingsView> {
  const settings = await readLeaveSettings(client, companyId);
  const r = await client.query<{ actor_member_id: string }>(
    'SELECT actor_member_id FROM app.leave_accrual_route WHERE company_id = $1', [companyId]);
  return { ...settings, route_actor_member_id: r.rows[0]?.actor_member_id ?? null };
}

function setSetting(client: PoolClient, companyId: string, key: string, value: unknown) {
  return client.query('SELECT app.manage_company_setting($1, $2, $3, $4::jsonb)', ['SET', companyId, key, JSON.stringify(value)]);
}

/** SPEC §3 PUT 0~5. effectiveFrom 은 판정 켜짐을 시험에서 주입하는 자리다(기본 = 상수) */
export async function saveLeaveSettings(client: PoolClient, companyId: string, memberId: string, input: LeaveSettingsInput,
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM): Promise<LeaveSettingsView> {
  if (input.mode !== 'OFF' && effectiveFrom === '9999-12-31') {
    throw new HttpError(409, 'ATTENDANCE_RULE_REQUIRED', '출근율 판정 규칙이 정해진 뒤에 연차 발생을 켤 수 있습니다');
  }
  await lockAttendance(client, companyId);
  const current = await readLeaveSettings(client, companyId);
  const modeChanged = input.mode !== current.mode;
  if (modeChanged && current.locked) {
    throw new HttpError(409, 'LEAVE_MODE_LOCKED', '연차 원장 기록이 있어 발생 방식을 바꿀 수 없습니다');
  }
  if (modeChanged) await setSetting(client, companyId, LEAVE_ACCRUAL_KEY, { mode: input.mode });
  if (input.attendance_basis !== undefined
    && (current.basis_history.length === 0 || input.attendance_basis !== current.attendance_basis)) {
    await setSetting(client, companyId, ATTENDANCE_BASIS_KEY, { basis: input.attendance_basis });
  }
  if (input.mode !== 'OFF') {
    const missing: StatutoryAccrual[] = [];
    if (current.policies.annual === null) missing.push('STATUTORY_ANNUAL');
    if (current.policies.monthly === null) missing.push('STATUTORY_MONTHLY');
    for (const accrual of missing) {
      await client.query(`INSERT INTO app.leave_policy (company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
        VALUES ($1, NULL, $2, $3, $4::jsonb, $5, NULL)`,
      [companyId, accrual, STATUTORY_NAMES[accrual], JSON.stringify(statutoryRule(accrual)), STATUTORY_POLICY_VALID_FROM]);
    }
  }
  await client.query(`INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)
    ON CONFLICT (company_id) DO UPDATE SET actor_member_id = excluded.actor_member_id, updated_at = clock_timestamp()`,
  [companyId, memberId]);
  return readLeaveSettingsView(client, companyId);
}
```

### §3 새 파일 src/server/hr/leave/adjust.ts

```ts
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { LeaveBucket } from '@/lib/hr/leaveEntitlement';
import { HttpError } from '@/server/http/errors';
import { date, lockAttendance, requirePermission, text, uuid } from '@/server/hr/w4/schema';
import { readLeaveEmployees } from './employees';
import { employeeGrants, leaveWindows } from './grants';
import { readLeaveSettings } from './settings';

export const leaveAdjustInput = z.object({
  employee_id: uuid,
  accrual: z.enum(['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY']),
  event_date: date,
  hours: z.number().int().min(-2000).max(2000).refine((h) => h !== 0),
  reason: text(500),
}).strict();
export type LeaveAdjustInput = z.infer<typeof leaveAdjustInput>;
export interface LeaveAdjustment {
  id: string; employee_id: string; leave_policy_id: string; event_date: string; hours: number; reason: string;
}

/** SPEC §7 조정: 회사 잠금 → 직원(지금 RLS) → 본인 금지 → 직원 지점 create 권한 → 모드 → 정책 창 → ADJUST 1행 */
export async function adjustLeave(client: PoolClient, companyId: string, memberId: string, input: LeaveAdjustInput): Promise<LeaveAdjustment> {
  await lockAttendance(client, companyId);
  const [emp] = await readLeaveEmployees(client, companyId, { employeeId: input.employee_id });
  if (!emp) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다');
  const owner = await client.query<{ member_id: string | null }>(
    'SELECT member_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, emp.id]);
  if (owner.rows[0]?.member_id === memberId) {
    throw new HttpError(403, 'LEAVE_ADJUST_SELF_FORBIDDEN', '본인 연차는 조정할 수 없습니다');
  }
  await requirePermission(client, 'create', 'leave_ledger', emp.branch_id);
  const settings = await readLeaveSettings(client, companyId);
  const bucket: LeaveBucket = input.accrual === 'STATUTORY_ANNUAL' ? 'ANNUAL' : 'MONTHLY';
  const policyId = bucket === 'ANNUAL' ? settings.policies.annual : settings.policies.monthly;
  if (settings.mode === 'OFF' || policyId === null) throw new HttpError(409, 'LEAVE_ACCRUAL_OFF', '연차 발생이 꺼져 있습니다');
  const windows = leaveWindows(emp.hired_on, employeeGrants(emp, settings.mode, input.event_date), input.event_date);
  const w = bucket === 'ANNUAL' ? windows.annual : windows.monthly;
  if (w === null || input.event_date < w.from || input.event_date > w.to) {
    throw new HttpError(409, 'LEAVE_ADJUST_OUTSIDE_PERIOD', '조정 날짜가 그 연차 기간 밖입니다');
  }
  const r = await client.query<{ id: string }>(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id,
      event_date, units, event_type, source_type, source_id, idempotency_key, reason)
    VALUES ($1, $2, $3, $4, $5, $6, 'ADJUST', 'HR_ADJUST', app.current_request_id(), 'adjust:' || app.current_request_id()::text, $7)
    RETURNING id`, [companyId, emp.branch_id, emp.id, policyId, input.event_date, input.hours, input.reason]);
  return { id: r.rows[0].id, employee_id: emp.id, leave_policy_id: policyId, event_date: input.event_date, hours: input.hours, reason: input.reason };
}
```

창 비교는 grants.ts(C):9-12 `LeaveWindow { from, to }` 를 쓴다(월차 창은 언제나 있고 연차 창은 event_date 를 포함하는 ANNUAL 부여가 없으면 null — grants.ts:25-30).

### §4 라우트 두 개(새 파일)

- src/app/api/v2/hr/leave-accrual/settings/route.ts

```ts
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { leaveSettingsInput, readLeaveSettingsView, saveLeaveSettings } from '@/server/hr/leave/saveSettings';

export const GET = hrRoute(defineRoute({
  method: 'GET', readOnly: true, action: 'read', resourceType: 'company_setting', successStatus: 200, schema: z.object({}).strict(),
  handler: (ctx) => readLeaveSettingsView(ctx.client, ctx.companyId),
}));

export const PUT = hrRoute(defineRoute({
  method: 'PUT', action: 'manage', resourceType: 'company_setting', schema: leaveSettingsInput, successStatus: 200,
  handler: (ctx) => saveLeaveSettings(ctx.client, ctx.companyId, ctx.memberId, ctx.input),
}));
```

- src/app/api/v2/hr/leave-adjustments/route.ts

```ts
import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { adjustLeave, leaveAdjustInput } from '@/server/hr/leave/adjust';

export const POST = hrRoute(defineRoute({
  method: 'POST', action: 'create', resourceType: 'leave_ledger', schema: leaveAdjustInput, successStatus: 201,
  handler: (ctx) => adjustLeave(ctx.client, ctx.companyId, ctx.memberId, ctx.input),
}));
```

PUT 라우트 handler 에 effectiveFrom 인자를 넘기지 않는다(운영 경로는 언제나 상수). tsc 가 ctx.input 타입을 못 맞추면 `defineRoute<LeaveSettingsInput>`·`defineRoute<LeaveAdjustInput>` 로 제네릭을 적는다(as any 금지).

### §5 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR156-LVF.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 owns 다섯 파일 줄 수(전부 200 이하) ④ "남은 막음" 표 한 줄:

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/server/hr/leave/saveSettings.ts 의 `effectiveFrom === '9999-12-31'` 줄 | mode ≠ OFF 저장을 409 ATTENDANCE_RULE_REQUIRED 로 막음(OFF·basis 저장은 됨) | leave-80 ③④ 출근율 판정 규칙과 src/lib/hr/leaveAttendanceRate.ts:7 실제 시행일 |

- 아래 커밋을 한 번 한다(owns 다섯 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR156 연차 방식 설정 GET/PUT·HR 조정 POST — 판정 꺼짐 409, 원장 뒤 방식 잠금, 법정 정책·route 생성, 사유·창·본인 금지 조정"

## 허용

- §1 시험, §2·§3 모듈, §4 라우트 두 개 새로 만들기, REPORT 쓰기, §5 의 커밋 한 번.

## 금지

- §2 0단계(판정 꺼짐 409)를 lockAttendance·읽기 뒤로 옮기거나 빼는 것 금지 — 거부 시험이 쓰기 0 을 단언한다. PUT 라우트에서 effectiveFrom 을 넘겨 0단계를 끄는 것 금지.
- company_setting 에 직접 INSERT·UPDATE 하는 것, operations/w4/settings.ts 의 setCompanySetting 을 쓰는 것, CANCEL 하는 것 금지(SPEC §3 — manage_company_setting SET 만).
- 잠금 확인(LEAVE_MODE_LOCKED)을 OFF 로 바꿀 때만 하거나 basis 변경까지 막는 것 금지. 바뀌지 않은 값을 SET 하는 것 금지.
- 조정에서 본인 대상 확인·requirePermission(직원 지점)·창 확인을 빼는 것, 사유 없는 ADJUST 를 쓰는 것, hours 를 소수로 받는 것, 본문 branch_id 를 받는 것 금지. 조정을 ACCRUAL·USE 로 쓰는 것 금지.
- src/server/hr/leave/grants.ts·settings.ts·employees.ts·tests/pg/fixtures/pg_leave_accrual_fixture.ts 수정 금지(앞 조각). db/migrations 수정 금지.
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지.
- 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(lint 경고 상한).
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
