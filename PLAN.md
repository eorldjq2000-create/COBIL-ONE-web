---
intent: "PGR153-LVC: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 C)의 읽기 모듈 세 개(grants·settings·employees)와 PG 픽스처를 만든다 — 직원별 유효 부여·창 계산, 회사 방식·판정 기준·법정 정책·잠금 읽기, 마지막 재직일 읽기와 회사 전체 보기. 0073(조각 A) 없이 돈다"
risk: medium
owns:
  - src/server/hr/leave/grants.ts
  - src/server/hr/leave/grants.test.ts
  - src/server/hr/leave/settings.ts
  - src/server/hr/leave/employees.ts
  - tests/pg/fixtures/pg_leave_accrual_fixture.ts
  - tests/pg/pg_leave_read.test.ts
  - REPORT_PGR153-LVC.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 6f197668, 11-20). src/server/hr/leave/ 폴더는 아직 없다(src/server/hr 에는 employeeProfile.ts·w4 만). 계산식 src/lib/hr/leaveEntitlement.ts:1(LeaveMode HIRE_DATE·FISCAL_JAN1·OFF), :4-12(LeaveGrant — bucket·days·grantDate·expireDate·basis·hours?), :42 addMonthsCivil, :62 addDaysCivil, :91-171 computeAllLeaveGrants, :174-176 computeLeaveGrants(grantDate ≤ asOf ≤ expireDate 만). src/lib/hr/leaveAttendanceGrants.ts:106-124 computeLeaveGrantsWithAttendance — attendance 인자가 없으면 :112 에서 computeLeaveGrants 로 간다(지금 동작 그대로). BasisHistoryEntry·AttendanceBasis src/lib/hr/leaveAttendanceRate.ts:4·:15-19. 옛 경로 창 src/services/leave/leaveBalance.service.ts:57-80(월차 창 입사일~1주년 전날, 연차 창 asOf 를 포함하는 ANNUAL 부여). 회사 전체 보기 저장·켜기·복원 원문 src/server/engines/approval/documentAccess.ts:77-88. 설정 503 모양 src/server/auth/readFeatureFlags.ts:16-22(그 함수는 effective_from 이 지금 이전인 행만 보지만 여기서는 같은 요청 SET 을 보려고 그 조건을 쓰지 않는다). HttpError(status, code, message) src/server/http/errors.ts:1-11. withRequest src/server/db/withRequest.ts:5-30, RequestContext src/server/db/types.ts(user_id·companyId·branchId). company_setting 0001_init.sql:141-150(setting_key·value jsonb·effective_from·effective_to, 취소 세 열 같이), 쓰기는 manage_company_setting 0002_hardening.sql:165-200(SET 은 effective_from = clock_timestamp()), cobil_app 은 company_setting SELECT 만(0001_init.sql:4307). employee 0001_init.sql:1937-1950(hired_on not null, terminated_on, status ONBOARDING·ACTIVE·LEAVE·TERMINATED), employment_contract 0001_init.sql:1953-1962(starts_on not null, ends_on, contract_type not null). 시험 시드 tests/pg/fixtures/seed.ts:4-23(companyA·B, branchA, taxUnitA, userA·B 는 '*' '*' COMPANY 권한 :86-95, memberA), 시험 환경 tests/pg/fixtures/pgr5_attendance_fixture.ts:17-55(createAttendanceEnv·destroyAttendanceEnv). vitest.pg.config.mts 는 '@' 별칭을 src 로 푼다. 법정 정책 모양·valid_from 상수는 SPEC §1·§3 ④ [확인]."
tests_checked:
  - "src/lib/hr/leaveEntitlement.test.ts·leaveAttendanceGrants.test.ts — 계산 라이브러리는 고치지 않는다. 회귀 확인용으로 verify 에 넣음"
  - "plan-lint 이름 대조에 걸리는 settings·employees·grants 이름의 기존 시험은 다른 폴더의 다른 모듈이다(src/server/hr/leave 는 새 폴더) — 확인만"
  - "tests/pg/pgr5_attendance_*.test.ts — pgr5_attendance_fixture.ts 를 다시 내보내기만 하고 고치지 않으므로 영향 없음(확인만)"
verify: npx vitest run src/server/hr/leave/grants.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveAttendanceGrants.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_read.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR153-LVC — 연차 읽기 모듈(grants·settings·employees)과 PG 픽스처

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §2 ②(마지막 재직일)·§3(방식 저장소)·§4(잔여 조회의 grants·withCompanyWide)·§8 C. 사장님 승인 11-20 21:50(SPEC §10-1).
이 계약은 조각 A 의 새 표(leave_entitlement_check·leave_accrual_route)와 leave_ledger.reason 을 읽지도 쓰지도 않는다. 그래서 A 와 병렬로 돌고, A 가 먼저 병합돼도 그대로 통과한다.

## 할 일

### §1 실패하는 시험 먼저 — 시험 두 개와 픽스처

아래 세 파일을 그대로 만든다. §2 모듈이 없으므로 import 에서 전부 빨갛다. 만든 뒤 두 시험을 한 번씩 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다.

**새 파일 src/server/hr/leave/grants.test.ts**

```ts
import { describe, expect, it } from 'vitest';
import { computeAllLeaveGrants, type LeaveGrant, type LeaveMode } from '@/lib/hr/leaveEntitlement';
import { employeeGrants, grantHours, leaveWindows } from './grants';

const emp = (hired_on: string, last_day: string | null = null) => ({ hired_on, last_day });
const brief = (gs: LeaveGrant[]) => gs.map((g) => [g.bucket, g.grantDate, grantHours(g)]);

describe('PGR153 grants', () => {
  it('HIRE_DATE: 1년 미만은 월차, 1주년 당일은 연차 120시간, 창은 옛 경로와 같다', () => {
    const before = employeeGrants(emp('2025-03-15'), 'HIRE_DATE', '2025-04-15');
    expect(brief(before)).toEqual([['MONTHLY', '2025-04-15', 8]]);
    expect(leaveWindows('2025-03-15', before, '2025-04-15'))
      .toEqual({ monthly: { from: '2025-03-15', to: '2026-03-14' }, annual: null });
    const at = employeeGrants(emp('2025-03-15'), 'HIRE_DATE', '2026-03-15');
    expect(brief(at)).toEqual([['ANNUAL', '2026-03-15', 120]]);
    expect(leaveWindows('2025-03-15', at, '2026-03-15').annual).toEqual({ from: '2026-03-15', to: '2027-03-14' });
  });

  it('FISCAL_JAN1: 7/1 입사는 다음 해 1/1 에 월차 6건 + 비례 연차 64시간, 연차 창 [1/1, 12/31]', () => {
    const gs = employeeGrants(emp('2025-07-01'), 'FISCAL_JAN1', '2026-01-01');
    expect(gs.filter((g) => g.bucket === 'MONTHLY')).toHaveLength(6);
    expect(gs.filter((g) => g.bucket === 'ANNUAL').map((g) => [g.basis, g.grantDate, g.expireDate, grantHours(g)]))
      .toEqual([['FISCAL_PRORATED', '2026-01-01', '2026-12-31', 64]]);
    expect(leaveWindows('2025-07-01', gs, '2026-01-01'))
      .toEqual({ monthly: { from: '2025-07-01', to: '2026-06-30' }, annual: { from: '2026-01-01', to: '2026-12-31' } });
  });

  it('last_day = 1주년 전날이면 월차 11건·연차 0건, 1주년 당일이면 연차 포함(대법원 2021다227100)', () => {
    const eve = employeeGrants(emp('2025-03-15', '2026-03-14'), 'HIRE_DATE', '2026-03-14');
    expect(eve).toHaveLength(11);
    expect(eve.every((g) => g.bucket === 'MONTHLY')).toBe(true);
    const after = employeeGrants(emp('2025-03-15', '2026-03-14'), 'HIRE_DATE', '2026-03-15');
    expect(after).toEqual([]);
    expect(leaveWindows('2025-03-15', after, '2026-03-15').annual).toBeNull();
    expect(employeeGrants(emp('2025-03-15', '2026-03-15'), 'HIRE_DATE', '2026-03-15').map((g) => g.bucket)).toEqual(['ANNUAL']);
    expect(employeeGrants(emp('2025-03-15', '2025-06-20'), 'HIRE_DATE', '2025-08-01').map((g) => g.grantDate))
      .toEqual(['2025-04-15', '2025-05-15', '2025-06-15']);
  });

  it('모든 부여는 부여일에 목록에 있고 자기 버킷 창에 든다(입사일 1·15·28·29·31일 × 두 모드)', () => {
    for (const mode of ['HIRE_DATE', 'FISCAL_JAN1'] as LeaveMode[]) {
      for (const day of ['01', '15', '28', '29', '31']) {
        const hired = `2024-01-${day}`;
        for (const g of computeAllLeaveGrants({ joinDate: hired, asOf: '2027-12-31', mode })) {
          const list = employeeGrants(emp(hired), mode, g.grantDate);
          expect(list).toContainEqual(g);
          const w = leaveWindows(hired, list, g.grantDate)[g.bucket === 'MONTHLY' ? 'monthly' : 'annual'];
          expect(w?.to).toBe(g.expireDate);
          expect((w?.from ?? '9999-12-31') <= g.grantDate).toBe(true);
        }
      }
    }
  });

  it('OFF 는 부여·연차 창이 없고, hours 가 있으면 시간은 hours', () => {
    const off = employeeGrants(emp('2024-01-01'), 'OFF', '2026-01-01');
    expect(off).toEqual([]);
    expect(leaveWindows('2024-01-01', off, '2026-01-01').annual).toBeNull();
    expect(grantHours({ bucket: 'ANNUAL', days: 15, hours: 100, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY' }))
      .toBe(100);
  });
});
```

**새 파일 tests/pg/fixtures/pg_leave_accrual_fixture.ts** — 조각 A 의 표·열(check·route·reason)과 ADJUST 행은 넣지 않는다.

```ts
import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { withRequest } from '../../../src/server/db/withRequest';
import { STATUTORY_POLICY_VALID_FROM, statutoryRule, type StatutoryAccrual } from '../../../src/server/hr/leave/settings';
import { createAttendanceEnv, destroyAttendanceEnv, type AttendanceEnv } from './pgr5_attendance_fixture';

export type LeaveEnv = AttendanceEnv;
export const createLeaveEnv = createAttendanceEnv;
export const destroyLeaveEnv = destroyAttendanceEnv;

const uuid = () => crypto.randomUUID();
const cancelCols = (env: LeaveEnv, cancelled?: boolean) =>
  (cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null]);

export interface RequestAs { companyId?: string; userId?: string; branchId?: string | null }

export function inRequest<T>(env: LeaveEnv, fn: (c: PoolClient) => Promise<T>, o: RequestAs = {}): Promise<T> {
  return withRequest({ user_id: o.userId ?? env.seed.userAId, companyId: o.companyId ?? env.seed.companyAId, branchId: o.branchId ?? null }, fn);
}

export async function seedBranch(env: LeaveEnv, code: string): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, $4, $5)`,
    [id, env.seed.companyAId, env.seed.taxUnitAId, code, code]);
  return id;
}

export async function seedLeaveEmployee(env: LeaveEnv, o: {
  hiredOn: string; status?: string; branchId?: string | null; terminatedOn?: string | null;
  memberId?: string | null; companyId?: string; cancelled?: boolean;
}): Promise<string> {
  const id = uuid();
  const companyId = o.companyId ?? env.seed.companyAId;
  const defaultBranch = o.companyId ? null : env.seed.branchAId;
  await env.admin.query(`INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, terminated_on, status,
      member_id, cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, '연차 시험', $5, $6, $7, $8, $9, $10, $11)`,
  [id, companyId, o.branchId === undefined ? defaultBranch : o.branchId, id, o.hiredOn, o.terminatedOn ?? null,
    o.status ?? 'ACTIVE', o.memberId ?? null, ...cancelCols(env, o.cancelled)]);
  return id;
}

export async function seedContract(env: LeaveEnv, employeeId: string, o: {
  startsOn: string; endsOn?: string | null; cancelled?: boolean; companyId?: string; branchId?: string | null;
}): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.employment_contract (id, company_id, branch_id, employee_id, starts_on, ends_on, contract_type,
      cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
  [id, o.companyId ?? env.seed.companyAId, o.branchId ?? null, employeeId, o.startsOn, o.endsOn ?? null,
    o.endsOn ? 'FIXED_TERM' : 'PERMANENT', ...cancelCols(env, o.cancelled)]);
  return id;
}

async function insertPolicy(env: LeaveEnv, companyId: string, code: string, name: string, rule: unknown, validFrom: string) {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
    VALUES ($1, $2, NULL, $3, $4, $5::jsonb, $6, NULL)`, [id, companyId, code, name, JSON.stringify(rule), validFrom]);
  return id;
}

export async function seedStatutoryPolicies(env: LeaveEnv, companyId = env.seed.companyAId) {
  const one = (accrual: StatutoryAccrual, name: string) =>
    insertPolicy(env, companyId, accrual, name, statutoryRule(accrual), STATUTORY_POLICY_VALID_FROM);
  return { annual: await one('STATUTORY_ANNUAL', '연차'), monthly: await one('STATUTORY_MONTHLY', '월차') };
}

export function seedLegacyPolicy(env: LeaveEnv, companyId = env.seed.companyAId) {
  return insertPolicy(env, companyId, `LEGACY_${uuid()}`, '경조사', {}, '2020-01-01');
}

export async function seedSetting(env: LeaveEnv, key: string, value: unknown, effectiveFrom: string,
  o: { companyId?: string; cancelled?: boolean } = {}): Promise<string> {
  const id = uuid();
  await env.admin.query(`INSERT INTO app.company_setting (id, company_id, setting_key, value, effective_from,
      cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)`,
  [id, o.companyId ?? env.seed.companyAId, key, JSON.stringify(value), effectiveFrom, ...cancelCols(env, o.cancelled)]);
  return id;
}

export async function seedLedger(env: LeaveEnv, o: {
  employeeId: string; policyId: string; eventType: 'ACCRUAL' | 'USE'; units: string; eventDate: string;
  branchId?: string | null; sourceType?: string; sourceId?: string; reversalOfId?: string | null; companyId?: string;
}): Promise<string> {
  const r = await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, reversal_of_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
  [o.companyId ?? env.seed.companyAId, o.branchId === undefined ? env.seed.branchAId : o.branchId, o.employeeId, o.policyId,
    o.eventDate, o.units, o.eventType, o.sourceType ?? 'FIXTURE', o.sourceId ?? uuid(), o.reversalOfId ?? null, uuid()]);
  return r.rows[0].id as string;
}
```

**새 파일 tests/pg/pg_leave_read.test.ts** — 시험 순서가 뜻이 있다(회사 B 는 '값 없음' 시험 뒤에만 설정 행이 생긴다). 순서를 바꾸지 않는다.

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readLeaveEmployees, withCompanyWide } from '../../src/server/hr/leave/employees';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY, readLeaveSettings } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedContract, seedLeaveEmployee, seedLedger, seedLegacyPolicy,
  seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

describe('PGR153 연차 읽기 모듈', () => {
  let env: LeaveEnv;
  let branch2: string;
  beforeAll(async () => { env = await createLeaveEnv(); branch2 = await seedBranch(env, 'BR_A2'); });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const asB = () => ({ companyId: env.seed.companyBId, userId: env.seed.userBId });
  const one = async (employeeId: string) =>
    (await inRequest(env, (c) => readLeaveEmployees(c, env.seed.companyAId, { employeeId })))[0];

  it('last_day: 최신 계약 ends_on, 최신이 무기면 null, 계약 없으면 terminated_on, 취소 계약은 무시', async () => {
    const a = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2027-01-31' });
    await seedContract(env, a, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, a, { startsOn: '2026-03-15', endsOn: '2027-03-14' });
    expect(await one(a)).toMatchObject({ hired_on: '2025-03-15', last_day: '2027-03-14', last_day_source: 'CONTRACT' });
    const b = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2027-01-31' });
    await seedContract(env, b, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, b, { startsOn: '2026-03-15' });
    expect(await one(b)).toMatchObject({ last_day: null, last_day_source: null });
    const c = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2026-01-31' });
    expect(await one(c)).toMatchObject({ terminated_on: '2026-01-31', last_day: '2026-01-31', last_day_source: 'TERMINATED_ON' });
    const d = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    expect(await one(d)).toMatchObject({ terminated_on: null, last_day: null, last_day_source: null });
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedContract(env, e, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    await seedContract(env, e, { startsOn: '2026-03-15', endsOn: '2026-06-30', cancelled: true });
    expect(await one(e)).toMatchObject({ last_day: '2026-03-14', last_day_source: 'CONTRACT' });
    const f = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', terminatedOn: '2026-02-28' });
    await seedContract(env, f, { startsOn: '2025-03-15', endsOn: '2026-12-31', cancelled: true });
    expect(await one(f)).toMatchObject({ last_day: '2026-02-28', last_day_source: 'TERMINATED_ON' });
  });

  it('statuses 로 거르고, 취소 직원은 빠지고, hired_on 순이다', async () => {
    const active = await seedLeaveEmployee(env, { hiredOn: '2024-05-01', companyId: env.seed.companyBId });
    const onboarding = await seedLeaveEmployee(env, { hiredOn: '2024-04-01', status: 'ONBOARDING', companyId: env.seed.companyBId });
    await seedLeaveEmployee(env, { hiredOn: '2024-03-01', companyId: env.seed.companyBId, cancelled: true });
    const ids = async (statuses?: string[]) =>
      (await inRequest(env, (c) => readLeaveEmployees(c, env.seed.companyBId, { statuses }), asB())).map((x) => x.id);
    expect(await ids(['ACTIVE'])).toEqual([active]);
    expect(await ids()).toEqual([onboarding, active]);
  });

  it('withCompanyWide: 다른 지점 직원은 안에서만 보이고, 끝나거나 throw 한 뒤에는 다시 안 보인다', async () => {
    const other = await seedLeaveEmployee(env, { hiredOn: '2024-01-01', branchId: branch2 });
    await inRequest(env, async (c) => {
      const seen = async () => (await readLeaveEmployees(c, env.seed.companyAId, { employeeId: other })).length;
      expect(await seen()).toBe(0);
      expect(await withCompanyWide(c, seen)).toBe(1);
      expect(await seen()).toBe(0);
      await expect(withCompanyWide(c, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
      expect(await seen()).toBe(0);
      expect((await c.query('SELECT app.current_company_wide() AS v')).rows[0].v).toBe(false);
    }, { branchId: env.seed.branchAId });
  });

  it('settings: 값이 없으면 OFF·EXCEPTION·빈 이력·정책 없음·잠금 없음', async () => {
    expect(await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .toEqual({ mode: 'OFF', attendance_basis: 'EXCEPTION', basis_history: [], policies: { annual: null, monthly: null }, locked: false });
  });

  it('settings: mode 는 취소 안 된 마지막 행이고, 같은 요청에서 SET 한 값도 바로 보인다', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'FISCAL_JAN1' }, '2020-02-01T00:00:00Z');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'OFF' }, '2020-03-01T00:00:00Z', { cancelled: true });
    expect((await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId))).mode).toBe('FISCAL_JAN1');
    const mode = await inRequest(env, async (c) => {
      await c.query(`SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`,
        [env.seed.companyAId, LEAVE_ACCRUAL_KEY, JSON.stringify({ mode: 'HIRE_DATE' })]);
      return (await readLeaveSettings(c, env.seed.companyAId)).mode;
    });
    expect(mode).toBe('HIRE_DATE');
  });

  it('settings: basis 이력은 KST 날짜·UTC 시각이고 현재값은 마지막 행', async () => {
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'PUNCH' }, '2020-03-01T15:30:00Z');
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'EXCEPTION' }, '2020-03-02T01:00:00Z');
    const s = await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId));
    expect(s.basis_history).toEqual([
      { basis: 'PUNCH', from: '2020-03-02', at: '2020-03-01T15:30:00.000Z' },
      { basis: 'EXCEPTION', from: '2020-03-02', at: '2020-03-02T01:00:00.000Z' },
    ]);
    expect(s.attendance_basis).toBe('EXCEPTION');
  });

  it('settings: 법정 정책 id 를 읽고, locked 는 법정 정책 원장 행이 있을 때만(다른 지점 행 포함) true', async () => {
    const statutory = await seedStatutoryPolicies(env);
    const legacy = await seedLegacyPolicy(env);
    const emp = await seedLeaveEmployee(env, { hiredOn: '2024-01-01', branchId: branch2 });
    const read = () => inRequest(env, (c) => readLeaveSettings(c, env.seed.companyAId), { branchId: env.seed.branchAId });
    expect(await read()).toMatchObject({ policies: statutory, locked: false });
    await seedLedger(env, { employeeId: emp, policyId: legacy, eventType: 'ACCRUAL', units: '8', eventDate: '2024-02-01', branchId: branch2 });
    expect((await read()).locked).toBe(false);
    await seedLedger(env, { employeeId: emp, policyId: statutory.monthly, eventType: 'ACCRUAL', units: '8', eventDate: '2024-02-01', branchId: branch2 });
    expect((await read()).locked).toBe(true);
  });

  it('settings: 값 모양이 틀리면 503 LEAVE_SETTINGS_INVALID', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    await expect(inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .rejects.toMatchObject({ status: 503, code: 'LEAVE_SETTINGS_INVALID' });
  });
});
```

### §2 모듈 세 개(아래 그대로)

**새 파일 src/server/hr/leave/grants.ts**

```ts
import { addDaysCivil, addMonthsCivil, type LeaveGrant, type LeaveMode } from '@/lib/hr/leaveEntitlement';
import { computeLeaveGrantsWithAttendance } from '@/lib/hr/leaveAttendanceGrants';

export interface GrantEmployee {
  hired_on: string;
  last_day: string | null;
}

export interface LeaveWindow {
  from: string;
  to: string;
}

export function grantHours(g: LeaveGrant): number {
  return g.hours ?? g.days * 8;
}

/** asOf 에 유효한 부여 중 마지막 재직일 뒤 부여를 뺀 것(SPEC §2 ②). 출근율 판정을 켤 때 attendance 인자는 여기서만 넘긴다 */
export function employeeGrants(emp: GrantEmployee, mode: LeaveMode, asOf: string): LeaveGrant[] {
  return computeLeaveGrantsWithAttendance({ joinDate: emp.hired_on, asOf, mode })
    .filter((g) => emp.last_day === null || g.grantDate <= emp.last_day);
}

/** 옛 경로 창과 같다(leaveBalance.service.ts:64-80): 월차 [입사일, 1주년 전날], 연차는 asOf 를 포함하는 ANNUAL 부여 */
export function leaveWindows(hiredOn: string, grants: LeaveGrant[], asOf: string): { monthly: LeaveWindow; annual: LeaveWindow | null } {
  const annual = grants.find((g) => g.bucket === 'ANNUAL' && g.grantDate <= asOf && asOf <= g.expireDate);
  return {
    monthly: { from: hiredOn, to: addDaysCivil(addMonthsCivil(hiredOn, 12), -1) },
    annual: annual ? { from: annual.grantDate, to: annual.expireDate } : null,
  };
}
```

**새 파일 src/server/hr/leave/employees.ts**

```ts
import type { PoolClient } from 'pg';

export type LastDaySource = 'CONTRACT' | 'TERMINATED_ON';

export interface LeaveEmployee {
  id: string;
  branch_id: string | null;
  status: string;
  hired_on: string;
  terminated_on: string | null;
  last_day: string | null;
  last_day_source: LastDaySource | null;
}

interface EmployeeRow {
  id: string;
  branch_id: string | null;
  status: string;
  hired_on: string;
  terminated_on: string | null;
  has_contract: boolean;
  contract_ends_on: string | null;
}

const EMPLOYEE_SQL = `SELECT e.id, e.branch_id, e.status,
    to_char(e.hired_on, 'YYYY-MM-DD') AS hired_on,
    to_char(e.terminated_on, 'YYYY-MM-DD') AS terminated_on,
    (k.id IS NOT NULL) AS has_contract,
    to_char(k.ends_on, 'YYYY-MM-DD') AS contract_ends_on
  FROM app.employee e
  LEFT JOIN LATERAL (
    SELECT c.id, c.ends_on FROM app.employment_contract c
    WHERE c.company_id = e.company_id AND c.employee_id = e.id AND c.cancelled_at IS NULL
    ORDER BY c.starts_on DESC, c.id DESC LIMIT 1
  ) k ON true
  WHERE e.company_id = $1 AND e.cancelled_at IS NULL
    AND ($2::uuid IS NULL OR e.id = $2::uuid)
    AND ($3::text[] IS NULL OR e.status = ANY($3::text[]))
  ORDER BY e.hired_on, e.id`;

function toLeaveEmployee(row: EmployeeRow): LeaveEmployee {
  let lastDay = row.terminated_on;
  let source: LastDaySource | null = lastDay === null ? null : 'TERMINATED_ON';
  if (row.has_contract) {
    lastDay = row.contract_ends_on;
    source = lastDay === null ? null : 'CONTRACT';
  }
  return {
    id: row.id, branch_id: row.branch_id, status: row.status, hired_on: row.hired_on,
    terminated_on: row.terminated_on, last_day: lastDay, last_day_source: source,
  };
}

/** 직원 행과 마지막 재직일(SPEC §2 ②: 미취소 최신 계약의 ends_on, 계약이 없으면 terminated_on)을 한 쿼리로 읽는다. 지금 요청의 RLS 그대로다 */
export async function readLeaveEmployees(
  client: PoolClient,
  companyId: string,
  filter: { employeeId?: string; statuses?: string[] } = {},
): Promise<LeaveEmployee[]> {
  const r = await client.query<EmployeeRow>(EMPLOYEE_SQL, [companyId, filter.employeeId ?? null, filter.statuses ?? null]);
  return r.rows.map(toLeaveEmployee);
}

/** documentAccess.ts:77-88 과 같다: 회사 전체 보기를 잠깐 켜고 finally 에서 원래 값으로 되돌린다 */
export async function withCompanyWide<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  const saved = await client.query<{ val: string | null }>("SELECT current_setting('app.company_wide', true) AS val");
  await client.query("SELECT set_config('app.company_wide', 'true', true)");
  try {
    return await fn();
  } finally {
    await client.query("SELECT set_config('app.company_wide', $1, true)", [saved.rows[0]?.val || 'false']);
  }
}
```

**새 파일 src/server/hr/leave/settings.ts**

```ts
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { LeaveMode } from '@/lib/hr/leaveEntitlement';
import type { AttendanceBasis, BasisHistoryEntry } from '@/lib/hr/leaveAttendanceRate';
import { HttpError } from '@/server/http/errors';
import { withCompanyWide } from './employees';

export const LEAVE_ACCRUAL_KEY = 'hr.leave_accrual';
export const ATTENDANCE_BASIS_KEY = 'hr.attendance_basis';
/** 근태 run 의 정책 유효성 검사를 어떤 휴가 날짜로도 통과하게 하는 법정 정책 valid_from(SPEC §3 ④) */
export const STATUTORY_POLICY_VALID_FROM = '2000-01-01';

export type StatutoryAccrual = 'STATUTORY_ANNUAL' | 'STATUTORY_MONTHLY';

export function statutoryRule(accrual: StatutoryAccrual) {
  return { v: 1, unit: 'HOUR', accrual };
}

const modeValue = z.object({ mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']) }).strict();
const basisValue = z.object({ basis: z.enum(['PUNCH', 'EXCEPTION']) }).strict();

export interface StatutoryPolicies {
  annual: string | null;
  monthly: string | null;
}

export interface LeaveSettings {
  mode: LeaveMode;
  attendance_basis: AttendanceBasis;
  basis_history: BasisHistoryEntry[];
  policies: StatutoryPolicies;
  locked: boolean;
}

interface SettingRow {
  setting_key: string;
  value: unknown;
  from_kst: string;
  at_utc: string;
}

const invalid = () => new HttpError(503, 'LEAVE_SETTINGS_INVALID', '연차 설정을 확인할 수 없습니다');

/** 행이 곧 이력이다(SPEC §3). 같은 요청에서 SET 한 행도 보이게 effective_from 으로 거르지 않는다 */
async function readSettingRows(client: PoolClient, companyId: string): Promise<SettingRow[]> {
  const r = await client.query<SettingRow>(`SELECT setting_key, value,
      to_char(effective_from AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS from_kst,
      to_char(effective_from AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at_utc
    FROM app.company_setting
    WHERE company_id = $1 AND setting_key IN ($2, $3) AND cancelled_at IS NULL
    ORDER BY effective_from, id`, [companyId, LEAVE_ACCRUAL_KEY, ATTENDANCE_BASIS_KEY]);
  return r.rows;
}

export async function readStatutoryPolicies(client: PoolClient, companyId: string): Promise<StatutoryPolicies> {
  const r = await client.query<{ id: string; accrual: string }>(`SELECT id, accrual_rule->>'accrual' AS accrual FROM app.leave_policy
    WHERE company_id = $1 AND cancelled_at IS NULL AND accrual_rule IN ($2::jsonb, $3::jsonb)`,
  [companyId, JSON.stringify(statutoryRule('STATUTORY_ANNUAL')), JSON.stringify(statutoryRule('STATUTORY_MONTHLY'))]);
  const find = (accrual: StatutoryAccrual) => r.rows.find((row) => row.accrual === accrual)?.id ?? null;
  return { annual: find('STATUTORY_ANNUAL'), monthly: find('STATUTORY_MONTHLY') };
}

/** 법정 정책을 가리키는 원장 행이 하나라도 있으면 방식을 바꿀 수 없다(SPEC §3 PUT 2). 다른 지점 행도 센다 */
async function readLocked(client: PoolClient, companyId: string, policies: StatutoryPolicies): Promise<boolean> {
  const ids = [policies.annual, policies.monthly].filter((id): id is string => id !== null);
  if (ids.length === 0) return false;
  return withCompanyWide(client, async () => {
    const r = await client.query<{ v: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM app.leave_ledger WHERE company_id = $1 AND leave_policy_id = ANY($2::uuid[])) AS v',
      [companyId, ids]);
    return r.rows[0]?.v === true;
  });
}

export async function readLeaveSettings(client: PoolClient, companyId: string): Promise<LeaveSettings> {
  let mode: LeaveMode = 'OFF';
  const history: BasisHistoryEntry[] = [];
  for (const row of await readSettingRows(client, companyId)) {
    if (row.setting_key === LEAVE_ACCRUAL_KEY) {
      const parsed = modeValue.safeParse(row.value);
      if (!parsed.success) throw invalid();
      mode = parsed.data.mode;
    } else {
      const parsed = basisValue.safeParse(row.value);
      if (!parsed.success) throw invalid();
      history.push({ basis: parsed.data.basis, from: row.from_kst, at: row.at_utc });
    }
  }
  const policies = await readStatutoryPolicies(client, companyId);
  const attendanceBasis: AttendanceBasis = history.length > 0 ? history[history.length - 1].basis : 'EXCEPTION';
  return { mode, attendance_basis: attendanceBasis, basis_history: history, policies, locked: await readLocked(client, companyId, policies) };
}
```

- 날짜 열은 SQL 에서 `to_char(..., 'YYYY-MM-DD')` 로 문자열로 읽는다(pg 는 date 를 JS Date 로 바꾸므로). 배열 끝 원소는 `.at()` 대신 인덱스로 읽는다(tsconfig target ES2017).
- 모든 파일은 UTF-8(BOM 없이)·LF 로 편집 도구로 만든다. 셸 리다이렉트 금지(한글이 ?? 로 깨진 전례).

### §3 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR153-LVC.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 여섯 파일 줄 수(전부 200 이하) ④ "남은 막음" 표 — 없음.
- 아래 커밋을 한 번 한다(여섯 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR153 연차 읽기 모듈 — 직원별 유효 부여·창, 방식·판정 기준·법정 정책·잠금 읽기, 마지막 재직일·회사 전체 보기"

## 허용

- §1 의 시험 두 개와 픽스처, §2 의 모듈 세 개 새로 만들기, REPORT 쓰기, §3 의 커밋 한 번.

## 금지

- src/lib/hr/leaveEntitlement.ts:91 computeAllLeaveGrants 와 src/lib/hr/leaveAttendanceGrants.ts:106 computeLeaveGrantsWithAttendance 수정 금지. employeeGrants 는 :106 함수를 attendance 인자 없이 부른다 — computeLeaveGrants·computeAllLeaveGrants 를 직접 부르도록 바꾸는 것 금지.
- 조각 A 의 표·열(leave_entitlement_check·leave_accrual_route·leave_ledger.reason)을 읽거나 쓰는 것 금지. 픽스처에 ADJUST 행 넣기 금지(A 의 사유 CHECK 와 부딪친다).
- readSettingRows 에 `effective_from <= CURRENT_TIMESTAMP` 조건 추가 금지(같은 요청 SET 이 안 보인다). 값 모양이 틀린 행을 건너뛰고 기본값을 돌려주는 쉬운 길 금지 — 503 LEAVE_SETTINGS_INVALID 를 던진다.
- tests/pg/fixtures/pgr5_attendance_fixture.ts:17 과 tests/pg/fixtures/seed.ts:25 수정 금지(다시 내보내기만 한다). 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지.
