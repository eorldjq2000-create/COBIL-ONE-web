---
intent: "PGR154-LVD: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 D)의 발생 쓰기를 만든다 — 회사마다 오늘까지 생긴 법정 부여를 부여 기록(check)·원장 ACCRUAL 로 한 번만 쓰는 함수, 매일 KST 11:30 v2 cron 라우트와 일정. 출근율 판정이 꺼진 동안(시행일 9999-12-31)은 회사를 건너뛰고 skipped_attendance_off 를 센다"
risk: high
owns:
  - src/server/hr/leave/accrual.ts
  - src/app/api/v2/cron/leave-accrual/route.ts
  - src/server/cron/v2CronSchedule.ts
  - src/server/cron/v2CronSchedule.test.ts
  - tests/pg/pg_leave_accrual_cron.test.ts
  - REPORT_PGR154-LVD.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 73d2e395, 11-20). 전제: 조각 A(PGR151 0073, 병합 17bee457)와 조각 C(PGR153, 커밋 6591ef9a)와 PGR157-LINT(시험 준비 RequestAs 키 userId 를 user_id 로, lane/pgr157-lint)가 병합된 뒤 디스패치한다 — 레인 기준 해시는 클로드가 정한다. 새 코드에 eslint no-restricted-syntax 식별자(userId·companyCode·createdAt·updatedAt·isDeleted, eslint.config.mjs:41-63)를 쓰지 않는다 — npm run lint 는 경고 총합 상한(scripts/harness/lint-flat.mjs:8 MAX_WARNINGS 220)을 본다. 0073: leave_entitlement_check 열(company_id·branch_id·employee_id·leave_policy_id·basis·grant_date·expire_date·granted_hours int, 취소 세 열) 과 부분 유일 색인 leave_entitlement_check_once (company_id, employee_id, leave_policy_id, grant_date) where cancelled_at is null(0073:64-65), leave_accrual_route(company_id pk, actor_member_id, cobil_app select using true, 0073:79-95). leave_ledger 열 0001_init.sql:2038-2051(units numeric(10,4), idempotency_key unique(company_id, idempotency_key)). C 모듈: src/server/hr/leave/employees.ts:55 readLeaveEmployees(statuses 필터, last_day·last_day_source), :65 withCompanyWide, grants.ts:14 grantHours, :19 employeeGrants(asOf 에 유효한 부여, last_day 뒤 제외), settings.ts:75 readLeaveSettings(mode·policies.annual·monthly·locked), :8 LEAVE_ACCRUAL_KEY. 판정 시행일 상수 src/lib/hr/leaveAttendanceRate.ts:7 LEAVE_ATTENDANCE_EFFECTIVE_FROM = '9999-12-31'. 회사 잠금 src/server/hr/w4/schema.ts:52 lockAttendance. 회사마다 실행 계정 컨텍스트 모양 src/server/billing/autopay/renewal.ts:13-25(pool 로 route 표를 읽고 withRequest({user_id: actor_member_id, companyId})). begin_request 는 멤버십이 없으면 42501(0031_branch_scope.sql:94-120). cron 라우트 모양 src/app/api/v2/cron/subscription-renewal/route.ts:1-24, requireCronSecret src/server/cron/requireCronSecret.ts:9-47(없으면 500 CRON_NOT_CONFIGURED, 헤더 없음·틀림 401). 일정 src/server/cron/v2CronSchedule.ts:9-14('30 2 * * *' 묶음), 시험 v2CronSchedule.test.ts:9-16(경로 목록)·:61·:82(toHaveBeenCalledTimes(4)). wrangler crons 키는 바뀌지 않는다(같은 '30 2 * * *'). KST 날짜 src/server/time/kstDate.ts:8 todayKst. 시험 준비 tests/pg/fixtures/pg_leave_accrual_fixture.ts(createLeaveEnv·inRequest·seedLeaveEmployee·seedContract·seedSetting·seedStatutoryPolicies). 부여 계산 basis 값 src/lib/hr/leaveEntitlement.ts:9. FISCAL 7/1 입사 1/1 비례 64시간은 grants.test.ts 가 이미 고정. 새 라우트는 routeModuleMap.ts:11 의 cron 접두사로 해석된다(routeModuleMap.test.ts:11-56 이 route.ts 전부를 해석). error-leak-guard 는 src/app/api 의 route.ts 에서 err.message 를 센다."
tests_checked:
  - "src/server/modules/routeModuleMap.test.ts — v2 route.ts 를 전부 모아 해석한다. 새 cron 라우트가 해석되는지 확인용으로 verify 에 넣음(고치지 않음)"
  - "tests/pg/pgr70_token_expiry.test.ts — token-lot-expiry 라우트만 부른다. 일정 표 변경과 무관(확인만)"
  - "tests/pg/pg_leave_read.test.ts·pg_leave_accrual_schema.test.ts·src/server/hr/leave/grants.test.ts — 앞 조각 회귀(verify 에 넣음, 고치지 않음)"
verify: npx vitest run src/server/cron/v2CronSchedule.test.ts src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR154-LVD — 연차 발생 쓰기(함수·cron·일정)

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §0(판정 꺼진 동안 발생 건너뜀)·§2(발생 쓰기·expired_active)·§8 D·§9 D. 사장님 승인 11-20 21:50(SPEC §10-1 "딱 법만큼만").
i18n: 화면 문구(t())를 만들지 않는다 — 해당 없음.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_accrual_cron.test.ts

아래를 그대로 만든다. §2 모듈·§3 라우트가 없으므로 import 에서 빨갛다. 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다. 시험 순서가 뜻이 있다(앞 시험이 쓴 행 위에서 다음 시험의 수를 단언한다). 순서를 바꾸지 않는다.

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/cron/leave-accrual/route';
import { runLeaveAccrual, writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import { employeeGrants, grantHours } from '../../src/server/hr/leave/grants';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedContract, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01'; // 판정이 켜진 경우 — 시험에서만 effectiveFrom 인자로 넣는다
const KEYS = ['companies', 'errors', 'expired_active', 'mismatched', 'skipped', 'skipped_attendance_off', 'written'];

describe('PGR154 연차 발생 크론', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let emp1: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    await env.admin.query('INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)',
      [env.seed.companyAId, env.seed.memberAId]);
    emp1 = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const asB = () => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });
  const runA = (today: string, eff?: string) => inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, eff));
  const ledger = async (employeeId: string) => (await env.admin.query(
    `SELECT l.leave_policy_id, l.units::text AS units, to_char(l.event_date, 'YYYY-MM-DD') AS event_date, l.branch_id,
       l.source_type, l.source_id, l.idempotency_key, c.basis, c.granted_hours
     FROM app.leave_ledger l LEFT JOIN app.leave_entitlement_check c ON c.id = l.source_id
     WHERE l.employee_id = $1 AND l.event_type = 'ACCRUAL' ORDER BY l.event_date, l.leave_policy_id`, [employeeId])).rows;
  const total = async () => (await env.admin.query(`SELECT (SELECT count(*) FROM app.leave_ledger)::int
    + (SELECT count(*) FROM app.leave_entitlement_check)::int AS n`)).rows[0].n as number;

  it('판정이 꺼진 동안(기본 시행일)은 회사를 건너뛰고 skipped_attendance_off, 쓰기 0건', async () => {
    expect(await runA('2025-06-20')).toEqual({ kind: 'SKIPPED_ATTENDANCE_OFF', written: 0, mismatched: 0, expired_active: 0 });
    expect(await runLeaveAccrual('2025-06-20')).toEqual({
      companies: 1, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 1, expired_active: 0, errors: 0 });
    expect(await total()).toBe(0);
  });

  it('HIRE_DATE 입사 3개월 → 월차 ACCRUAL 3행(각 +8), 두 번 돌려도 3행', async () => {
    expect(await runA('2025-06-20', ON)).toEqual({ kind: 'DONE', written: 3, mismatched: 0, expired_active: 0 });
    expect(await runA('2025-06-20', ON)).toEqual({ kind: 'DONE', written: 0, mismatched: 0, expired_active: 0 });
    const rows = await ledger(emp1);
    expect(rows.map((r) => [r.event_date, r.units, r.leave_policy_id])).toEqual([
      ['2025-04-15', '8.0000', pol.monthly], ['2025-05-15', '8.0000', pol.monthly], ['2025-06-15', '8.0000', pol.monthly]]);
    for (const r of rows) {
      expect(r).toMatchObject({ branch_id: env.seed.branchAId, source_type: 'ENTITLEMENT_CHECK', basis: 'MONTHLY_ACCRUAL', granted_hours: 8 });
      expect(r.idempotency_key).toBe(`accrual:${r.source_id}`);
    }
  });

  it('1주년 전날까지 월차 11행, 1주년 당일 연차 +120 1행·월차 그대로', async () => {
    await runA('2026-03-14', ON);
    expect((await ledger(emp1)).filter((r) => r.leave_policy_id === pol.monthly)).toHaveLength(11);
    await runA('2026-03-15', ON);
    const rows = await ledger(emp1);
    expect(rows.filter((r) => r.leave_policy_id === pol.monthly)).toHaveLength(11);
    expect(rows.filter((r) => r.leave_policy_id === pol.annual).map((r) => [r.event_date, r.units, r.basis]))
      .toEqual([['2026-03-15', '120.0000', 'ANNIVERSARY']]);
  });

  it('FISCAL_JAN1: 7/1 입사는 다음 해 1/1 에 비례 연차 64시간 1행 + 월차 6행, 지점 없는 직원은 branch null', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'FISCAL_JAN1' }, '2020-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    const polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-07-01', companyId: env.seed.companyBId });
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyBId, '2026-01-01', ON), asB()))
      .toEqual({ kind: 'DONE', written: 7, mismatched: 0, expired_active: 0 });
    const rows = await ledger(e);
    expect(rows.filter((r) => r.leave_policy_id === polB.monthly)).toHaveLength(6);
    expect(rows.filter((r) => r.leave_policy_id === polB.annual).map((r) => [r.event_date, r.units, r.basis]))
      .toEqual([['2026-01-01', '64.0000', 'FISCAL_PRORATED']]);
    expect(rows.every((r) => r.branch_id === null)).toBe(true);
  });

  it('ONBOARDING·TERMINATED·취소 직원 0행, LEAVE 직원은 쓴다, 지난 기간은 채우지 않고 지금 기간 부여만 쓴다', async () => {
    const skip = [
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'ONBOARDING' }),
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'TERMINATED' }),
      await seedLeaveEmployee(env, { hiredOn: '2025-03-15', cancelled: true }),
    ];
    const onLeave = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'LEAVE' });
    const old = await seedLeaveEmployee(env, { hiredOn: '2020-01-10' });
    await runA('2025-06-20', ON);
    for (const id of skip) expect(await ledger(id)).toEqual([]);
    expect(await ledger(onLeave)).toHaveLength(3);
    const expected = employeeGrants({ hired_on: '2020-01-10', last_day: null }, 'HIRE_DATE', '2025-06-20');
    expect(expected).toHaveLength(1);
    expect((await ledger(old)).map((r) => [r.event_date, Number(r.units)])).toEqual([[expected[0].grantDate, grantHours(expected[0])]]);
  });

  it('1년 계약(ends_on = 1주년 전날)은 1주년에 0행·expired_active 1, 갱신 계약을 넣으면 다음 실행에 연차 1행', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2024-02-01' });
    await seedContract(env, e, { startsOn: '2024-02-01', endsOn: '2025-01-31' });
    await runA('2025-01-31', ON);
    expect(await ledger(e)).toHaveLength(11);
    expect(await runA('2025-02-01', ON)).toEqual({ kind: 'DONE', written: 0, mismatched: 0, expired_active: 1 });
    expect(await ledger(e)).toHaveLength(11);
    await seedContract(env, e, { startsOn: '2025-02-01', endsOn: '2026-01-31' });
    expect(await runA('2025-02-02', ON)).toMatchObject({ kind: 'DONE', expired_active: 0 });
    expect((await ledger(e)).filter((r) => r.basis === 'ANNIVERSARY').map((r) => [r.event_date, r.units]))
      .toEqual([['2025-02-01', '120.0000']]);
  });

  it('저장된 부여 시간이 계산과 다르면 쓰지 않고 mismatched 1, 저장값 그대로', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-08-10' });
    await env.admin.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, basis,
      grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', '2025-09-10', '2026-08-09', 4)`,
    [env.seed.companyAId, env.seed.branchAId, e, pol.monthly]);
    expect(await runA('2025-09-10', ON)).toMatchObject({ kind: 'DONE', mismatched: 1 });
    expect(await ledger(e)).toEqual([]);
    expect((await env.admin.query('SELECT granted_hours FROM app.leave_entitlement_check WHERE employee_id = $1', [e])).rows)
      .toEqual([{ granted_hours: 4 }]);
  });

  it('OFF 회사는 SKIPPED·쓰기 0', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'OFF' }, '2021-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    const before = await total();
    expect(await inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyBId, '2026-02-01', ON), asB()))
      .toEqual({ kind: 'SKIPPED', written: 0, mismatched: 0, expired_active: 0 });
    expect(await total()).toBe(before);
  });

  it('실행 계정 멤버십이 없는 회사는 errors 1, 다른 회사는 그대로 돈다', async () => {
    await env.admin.query('INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)',
      [env.seed.companyBId, crypto.randomUUID()]);
    const e = await seedLeaveEmployee(env, { hiredOn: '2026-01-05' });
    const s = await runLeaveAccrual('2026-02-05', ON);
    expect(Object.keys(s).sort()).toEqual(KEYS);
    expect(s).toMatchObject({ companies: 2, errors: 1, skipped_attendance_off: 0 });
    expect(await ledger(e)).toHaveLength(1);
    expect(await runLeaveAccrual('2026-02-05')).toMatchObject({ companies: 2, errors: 1, skipped_attendance_off: 1, written: 0 });
  });

  it('cron 라우트: 비밀이 없거나 틀리면 401·쓰기 0, 맞으면 200 요약(운영 상수로는 쓰기 0)', async () => {
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'pgr154-secret';
    try {
      const before = await total();
      const call = (h?: string) => POST(new Request('http://localhost/api/v2/cron/leave-accrual',
        { method: 'POST', headers: h ? { 'x-cron-secret': h } : {} }));
      expect((await call()).status).toBe(401);
      expect((await call('wrong-secret!')).status).toBe(401);
      expect(await total()).toBe(before);
      const ok = await call('pgr154-secret');
      expect(ok.status).toBe(200);
      expect(Object.keys(await ok.json()).sort()).toEqual(KEYS);
      expect(await total()).toBe(before);
    } finally {
      if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
  });
});
```

### §2 새 파일 src/server/hr/leave/accrual.ts (아래 그대로)

```ts
import type { PoolClient } from 'pg';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { lockAttendance } from '@/server/hr/w4/schema';
import { todayKst } from '@/server/time/kstDate';
import { readLeaveEmployees, withCompanyWide } from './employees';
import { employeeGrants, grantHours } from './grants';
import { readLeaveSettings } from './settings';

/** 출근율 판정이 꺼져 있다는 시행일 값(leaveAttendanceRate.ts:7). 이 동안 부여하면 결근자에게 법보다 더 주므로 쓰지 않는다(SPEC §0) */
const ATTENDANCE_RULE_OFF = '9999-12-31';

export interface CompanyAccrualResult {
  kind: 'DONE' | 'SKIPPED' | 'SKIPPED_ATTENDANCE_OFF';
  written: number;
  mismatched: number;
  expired_active: number;
}

export interface AccrualSummary {
  companies: number;
  written: number;
  mismatched: number;
  skipped: number;
  skipped_attendance_off: number;
  expired_active: number;
  errors: number;
}

const empty = (kind: CompanyAccrualResult['kind']): CompanyAccrualResult => ({ kind, written: 0, mismatched: 0, expired_active: 0 });

const INSERT_CHECK = `INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, basis,
    grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  ON CONFLICT (company_id, employee_id, leave_policy_id, grant_date) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`;
const INSERT_ACCRUAL = `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
    event_type, source_type, source_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, 'ACCRUAL', 'ENTITLEMENT_CHECK', $7, $8)`;
const STORED_HOURS = `SELECT granted_hours FROM app.leave_entitlement_check
  WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = $3 AND grant_date = $4 AND cancelled_at IS NULL`;

/** 한 회사의 오늘(KST)까지 생긴 법정 부여를 한 번만 쓴다(SPEC §2). effectiveFrom 은 시험만 바꾼다 */
export async function writeCompanyAccruals(
  client: PoolClient,
  companyId: string,
  today: string,
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
): Promise<CompanyAccrualResult> {
  await lockAttendance(client, companyId);
  const settings = await readLeaveSettings(client, companyId);
  if (settings.mode === 'OFF') return empty('SKIPPED');
  if (effectiveFrom === ATTENDANCE_RULE_OFF) return empty('SKIPPED_ATTENDANCE_OFF');
  const { annual, monthly } = settings.policies;
  if (annual === null || monthly === null) return empty('SKIPPED');
  const result = empty('DONE');
  // ponytail: 회사 하나를 한 트랜잭션으로 돈다. 직원이 수천 명이면 직원 단위로 나눈다(SPEC §11)
  await withCompanyWide(client, async () => {
    for (const emp of await readLeaveEmployees(client, companyId, { statuses: ['ACTIVE', 'LEAVE'] })) {
      if (emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today) {
        result.expired_active += 1;
        continue;
      }
      for (const g of employeeGrants(emp, settings.mode, today)) {
        const policyId = g.bucket === 'MONTHLY' ? monthly : annual;
        const hours = grantHours(g);
        const ins = await client.query<{ id: string }>(INSERT_CHECK,
          [companyId, emp.branch_id, emp.id, policyId, g.basis, g.grantDate, g.expireDate, hours]);
        const checkId = ins.rows[0]?.id;
        if (checkId) {
          await client.query(INSERT_ACCRUAL, [companyId, emp.branch_id, emp.id, policyId, g.grantDate, hours, checkId, `accrual:${checkId}`]);
          result.written += 1;
        } else {
          const stored = await client.query<{ granted_hours: number }>(STORED_HOURS, [companyId, emp.id, policyId, g.grantDate]);
          if (stored.rows[0]?.granted_hours !== hours) result.mismatched += 1;
        }
      }
    }
  });
  return result;
}

/** leave_accrual_route 의 회사마다 그 실행 계정으로 돈다(renewal.ts:13-25 모양). 한 회사가 실패해도 다음 회사를 돈다 */
export async function runLeaveAccrual(
  today: string = todayKst(),
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
): Promise<AccrualSummary> {
  const { rows } = await getPool().query<{ company_id: string; actor_member_id: string }>(
    'SELECT company_id, actor_member_id FROM app.leave_accrual_route ORDER BY company_id LIMIT 1000');
  const summary: AccrualSummary = {
    companies: rows.length, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 0, expired_active: 0, errors: 0,
  };
  for (const route of rows) {
    try {
      const r = await withRequest({ user_id: route.actor_member_id, companyId: route.company_id },
        (client) => writeCompanyAccruals(client, route.company_id, today, effectiveFrom));
      summary.written += r.written;
      summary.mismatched += r.mismatched;
      summary.expired_active += r.expired_active;
      if (r.kind === 'SKIPPED') summary.skipped += 1;
      if (r.kind === 'SKIPPED_ATTENDANCE_OFF') summary.skipped_attendance_off += 1;
    } catch (err: unknown) {
      summary.errors += 1;
      console.error('[leave-accrual] company failed', { code: (err as { code?: string } | null)?.code });
    }
  }
  return summary;
}
```

### §3 새 파일 src/app/api/v2/cron/leave-accrual/route.ts

src/app/api/v2/cron/subscription-renewal/route.ts:1-24 를 그대로 옮기고 두 줄만 바꾼다: :2 import 를 `import { runLeaveAccrual } from '@/server/hr/leave/accrual';` 로, :13 을 `const summary = await runLeaveAccrual();` 로. ERROR_MESSAGES·catch 블록은 글자 그대로 둔다(err.message 를 응답에 넣지 않는다 — error-leak-guard).

### §4 일정 표와 그 시험

- src/server/cron/v2CronSchedule.ts:13 `'/api/v2/cron/module-backfill',` 다음 줄에 `'/api/v2/cron/leave-accrual',` 한 줄을 더한다(묶음 끝). 다른 줄은 바꾸지 않는다.
- src/server/cron/v2CronSchedule.test.ts 는 세 곳만 바꾼다:
  - :10 `'/api/v2/cron/fx-collect',` 다음 줄에 `'/api/v2/cron/leave-accrual',` 를 더한다.
  - :61 과 :82 의 `expect(fetchMock).toHaveBeenCalledTimes(4);` 를 각각 `toHaveBeenCalledTimes(5)` 로.
  - 시험 제목(:7 '경로 6개')과 그 밖의 단언은 바꾸지 않는다(제목 변경은 시험 이름 검사에 걸린다 — REPORT 에 "제목의 6개는 옛 수" 한 줄).

### §5 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR154-LVD.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 owns 다섯 파일 줄 수(전부 200 이하) ④ "남은 막음" 표:

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/server/hr/leave/accrual.ts (writeCompanyAccruals 의 ATTENDANCE_RULE_OFF 분기) | 시행일이 9999-12-31 인 동안 회사마다 SKIPPED_ATTENDANCE_OFF, 발생 0 | leave-80 ③④(출근율 입력·스냅샷) 병합 뒤 leaveAttendanceRate.ts:7 상수를 실제 날짜로 바꾸는 계약 |

- 아래 커밋을 한 번 한다(owns 다섯 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR154 연차 발생 쓰기 — 회사별 법정 부여 check·ACCRUAL 한 번, 매일 11:30 cron, 판정 꺼진 동안 건너뜀"

## 허용

- §1 시험, §2 모듈, §3 라우트 새로 만들기, §4 의 두 파일 지정한 줄만 바꾸기, REPORT 쓰기, §5 의 커밋 한 번.

## 금지

- ATTENDANCE_RULE_OFF 분기를 지우거나 조건을 `today < effectiveFrom` 처럼 바꾸는 것 금지(설계가 정한 막음이다). 시험이 빨갛다고 effectiveFrom 기본값을 '2000-01-01' 로 바꾸는 쉬운 길 금지 — 판정 켜진 경우는 시험만 인자로 넣는다.
- ON CONFLICT 를 빼고 미리 SELECT 로 중복을 거르는 것 금지(동시 실행에서 두 번 쓴다). 저장값과 다르면 UPDATE 로 고치는 것 금지 — mismatched 만 센다(SPEC §2 정정). EXPIRE 행·지난 기간 채우기 금지.
- src/server/hr/leave/grants.ts·settings.ts·employees.ts·tests/pg/fixtures/pg_leave_accrual_fixture.ts·db/migrations/0073_leave_accrual.sql 수정 금지(앞 조각). workers/cron-trigger/wrangler.toml 수정 금지(키가 그대로다).
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지(§4 의 세 곳만 예외). 기능 삭제·503 대체 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지 — 한글이 ?? 로 깨진 전례).
