---
intent: "PGR155-LVE: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 E)의 잔여 조회를 만든다 — 공통 함수 readLeaveBalance(잔여 = 기간 창 안 발생 + 조정 − 사용, 신청 대기분 따로, 원장에 없는 계산 부여는 PROJECTED, 저장·계산이 다르면 mismatch, 계약 끝난 재직자는 contract_expired), 본인 GET 과 관리자 GET(회사·지점 격리)"
risk: medium
owns:
  - src/server/hr/leave/balance.ts
  - src/app/api/v2/hr/me/leave-balance/route.ts
  - src/app/api/v2/hr/leave-balance/route.ts
  - tests/pg/pg_leave_balance.test.ts
  - REPORT_PGR155-LVE.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 73d2e395, 11-20). 전제: 조각 A(PGR151 0073, 병합 17bee457)와 조각 C(PGR153, 커밋 6591ef9a)와 PGR157-LINT(시험 준비 RequestAs 키 userId 를 user_id 로, lane/pgr157-lint)가 병합된 뒤 디스패치한다 — 레인 기준 해시는 클로드가 정한다. 새 코드에 eslint no-restricted-syntax 식별자(userId·companyCode·createdAt·updatedAt·isDeleted, eslint.config.mjs:41-63)를 쓰지 않는다 — npm run lint 는 경고 총합 상한(scripts/harness/lint-flat.mjs:8 MAX_WARNINGS 220)을 본다. 0073: leave_entitlement_check(basis·grant_date·expire_date·granted_hours int, company_branch_scope RLS, 0073:35-77), leave_ledger.reason(0073:28). leave_ledger 0001_init.sql:2038-2051(units numeric(10,4), event_type ACCRUAL·USE·ADJUST, 역분개는 USE 양수), leave_request 0001_init.sql:2024-2036(status DRAFT·SUBMITTED·APPROVED·REJECTED·CANCELLED, units numeric, document_no). C 모듈: src/server/hr/leave/employees.ts:55 readLeaveEmployees(지금 RLS 그대로, last_day·last_day_source·status·branch_id, member_id 없음), :65 withCompanyWide(fn 은 인자 없음), grants.ts:14 grantHours, :19 employeeGrants, :25 leaveWindows(월차 창 [입사일, 1주년 전날], 연차 창은 asOf 를 포함하는 ANNUAL 부여, 없으면 null), settings.ts:75 readLeaveSettings(mode·policies). 옛 경로 식 src/services/leave/leaveBalance.service.ts:123-124(balance = alloc + adj − used). BucketBalance 모양 src/hooks/hr/useLeaveBalance.ts:5-14. 본인 라우트 모양 src/app/api/v2/hr/me/attendance/route.ts:18-25(hrRoute(defineRoute), action·resourceType 없음, readOnly), findSelfEmployeeId src/server/hr/w4/selfAttendance.ts:12-27(없으면 404 EMPLOYEE_NOT_FOUND). hrRoute 는 중복 쿼리 400(src/server/hr/w4/schema.ts:87-98), uuid·date 스키마 :7-8. defineRoute 는 GET 쿼리를 schema 로 검사해 실패하면 400 VALIDATION_ERROR(src/server/http/defineRoute.ts:56-62), action·resourceType 이 있으면 can() 실패 403 FORBIDDEN(:93-102). 정책 유효성 조건 src/server/engines/attendance/load.ts:79-85. 관리자 전용 유형 src/lib/hr/leaveTypes.ts:52-54(requestable false), normalizeLeaveType :71, isRequestableLeaveType :89. KST 날짜 src/server/time/kstDate.ts:8 todayKst. 시험 준비 tests/pg/fixtures/pg_leave_accrual_fixture.ts, hrRequest tests/pg/fixtures/w4_h_env.ts:12-20, 시드 권한 tests/pg/fixtures/seed.ts:86-95(userA·B 는 COMPANY '*', userNoPerm 은 branchA 에 read placeholder 만), 권한 없는 직원 라우트 시험 모양 tests/pg/pgr55_self_attendance_noperm.test.ts. 새 라우트는 routeModuleMap.ts:31 의 hr 접두사로 해석된다(routeModuleMap.test.ts:11-56)."
tests_checked:
  - "src/server/modules/routeModuleMap.test.ts — v2 route.ts 를 전부 모아 해석한다. 새 hr 라우트 두 개가 해석되는지 확인용으로 verify 에 넣음(고치지 않음)"
  - "tests/pg/pgr55_self_attendance_noperm.test.ts·pgr50_self_attendance_state.test.ts — hr/me/attendance 만 부른다. findSelfEmployeeId 를 읽기만 하므로 영향 없음(확인만)"
  - "tests/pg/pg_leave_read.test.ts·pg_leave_accrual_schema.test.ts·src/server/hr/leave/grants.test.ts — 앞 조각 회귀(verify 에 넣음, 고치지 않음)"
verify: npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR155-LVE — 연차 잔여 조회(공통 함수·본인 GET·관리자 GET)

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §2(mismatch·contract_expired)·§4(잔여 조회)·§7(권한·격리)·§8 E·§9 E. 사장님 승인 11-20 21:50(SPEC §10-1).
i18n: 화면 문구(t())를 만들지 않는다 — 해당 없음. 이 계약은 아무것도 쓰지 않는다(두 라우트 모두 readOnly GET).

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_balance.test.ts

아래를 그대로 만든다. §2·§3 이 없으므로 import 에서 빨갛다. 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다. 시험 순서를 바꾸지 않는다(2번이 userNoPerm 에 권한을 더한다).

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getMine } from '../../src/app/api/v2/hr/me/leave-balance/route';
import { GET as getAdmin } from '../../src/app/api/v2/hr/leave-balance/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedContract, seedLeaveEmployee, seedLedger, seedSetting,
  seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR155 연차 잔여 조회', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let branch2: string;
  let self: string;
  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_A2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const read = (employeeId: string, asOf: string, today = asOf, branchId: string | null = null) =>
    inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, employeeId, asOf, today), { branchId });
  const seedAccrual = async (employeeId: string, grantDate: string, hours: number, branchId: string | null) => {
    const r = await env.admin.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id,
      basis, grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', $5, '2026-03-14', $6) RETURNING id`,
    [env.seed.companyAId, branchId, employeeId, pol.monthly, grantDate, hours]);
    await seedLedger(env, { employeeId, policyId: pol.monthly, eventType: 'ACCRUAL', units: String(hours), eventDate: grantDate,
      branchId, sourceType: 'ENTITLEMENT_CHECK', sourceId: r.rows[0].id });
  };
  const seedRequest = (employeeId: string, startsOn: string, units: number, status: string, cancelled = false) =>
    env.admin.query(`INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on,
      ends_on, units, status, cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11)`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, pol.monthly, startsOn, units, status,
      ...(cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])]);
  const writes = async () => (await env.admin.query(`SELECT (SELECT count(*) FROM app.leave_ledger)::int
    + (SELECT count(*) FROM app.leave_entitlement_check)::int + (SELECT count(*) FROM app.leave_request)::int AS n`)).rows[0].n as number;

  it('본인 GET: 권한 없는 직원도 200·자기 것만, policies 에 법정 정책, 모르는 쿼리·틀린 날짜 400, 직원 행 없으면 404', async () => {
    const res = await getMine(hrRequest(env, 'hr/me/leave-balance?as_of=2025-06-20', undefined, { token: env.deniedToken }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ employee_id: self, as_of: '2025-06-20', mode: 'HIRE_DATE', hired_on: '2025-03-15' });
    expect(body.monthly).toMatchObject({
      policy_id: pol.monthly, allocated_hours: 24, balance_hours: 24, period_start: '2025-03-15', period_end: '2026-03-14' });
    expect(body.annual).toMatchObject({ policy_id: pol.annual, allocated_hours: 0, period_start: null, period_end: null });
    expect(body.policies.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining([pol.annual, pol.monthly]));
    for (const q of [`employee_id=${self}`, 'foo=1', 'as_of=2025-02-30']) {
      expect((await getMine(hrRequest(env, `hr/me/leave-balance?${q}`, undefined, { token: env.deniedToken }))).status).toBe(400);
    }
    const none = await getMine(hrRequest(env, 'hr/me/leave-balance', undefined, { token: env.token }));
    expect([none.status, await code(none)]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
  });

  it('관리자 GET: read 없으면 403, 지점 권한자는 다른 지점 직원 404·같은 지점 200, 남의 회사 직원 404, 쓰기 0', async () => {
    const before = await writes();
    const other = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', branchId: branch2 });
    const foreign = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId });
    const get = (id: string, o: { token?: string; branch?: string; company?: string } = {}) =>
      getAdmin(hrRequest(env, `hr/leave-balance?employee_id=${id}&as_of=2025-06-20`, undefined, o));
    const branchOnly = { token: env.deniedToken, branch: env.seed.branchAId };
    expect((await get(self, branchOnly)).status).toBe(403);
    await env.admin.query(`INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id,
      valid_from) VALUES ($1, $2, $3, 'read', 'leave_ledger', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const hidden = await get(other, branchOnly);
    expect([hidden.status, await code(hidden)]).toEqual([404, 'EMPLOYEE_NOT_FOUND']);
    const ok = await get(self, branchOnly);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ employee_id: self, monthly: { allocated_hours: 24 } });
    expect(body).not.toHaveProperty('policies');
    expect((await get(foreign)).status).toBe(404);
    expect((await get(other, { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect((await get(self, { token: env.deniedToken })).status).toBe(403);
    expect(await writes()).toBe(before);
  });

  it('지점을 옮긴 직원의 옛 지점 발생·사용·조정도 합산한다(지점 범위 요청이어도)', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(e, '2025-04-15', 8, branch2);
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'USE', units: '-4', eventDate: '2025-05-01',
      branchId: branch2, sourceType: 'LEAVE_REQUEST' });
    await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, idempotency_key, reason) VALUES ($1, $2, $3, $4, '2025-05-02', 8, 'ADJUST', 'HR_ADJUST', $5, $6, '시험 조정')`,
    [env.seed.companyAId, branch2, e, pol.monthly, crypto.randomUUID(), crypto.randomUUID()]);
    const b = await read(e, '2025-06-20', '2025-06-20', env.seed.branchAId);
    expect(b.monthly).toMatchObject({ allocated_hours: 24, adjusted_hours: 8, used_hours: 4, balance_hours: 28, available_hours: 28 });
    expect(b.grants.map((g) => [g.grant_date, g.status, g.mismatch])).toEqual([
      ['2025-04-15', 'FINAL', false], ['2025-05-15', 'PROJECTED', false], ['2025-06-15', 'PROJECTED', false]]);
    expect(b.mismatch).toBe(false);
  });

  it('미래 as_of 연차는 PROJECTED 로 allocated 에 들고, TERMINATED 는 계산 부여가 없고, last_day·출처·contract_expired 가 있다', async () => {
    const f = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    const fut = await read(f, '2026-03-15', '2025-06-20');
    expect(fut.annual).toMatchObject({ allocated_hours: 120, period_start: '2026-03-15', period_end: '2027-03-14' });
    expect(fut.grants).toContainEqual(expect.objectContaining({
      bucket: 'ANNUAL', grant_date: '2026-03-15', hours: 120, status: 'PROJECTED', mismatch: false }));
    const t = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', status: 'TERMINATED', terminatedOn: '2025-12-31' });
    const term = await read(t, '2025-06-20');
    expect(term).toMatchObject({ last_day: '2025-12-31', last_day_source: 'TERMINATED_ON', contract_expired: false, grants: [] });
    expect(term.monthly?.allocated_hours).toBe(0);
    const k = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedContract(env, k, { startsOn: '2025-03-15', endsOn: '2026-03-14' });
    expect(await read(k, '2026-03-14')).toMatchObject({ last_day: '2026-03-14', last_day_source: 'CONTRACT', contract_expired: false });
    expect(await read(k, '2026-03-15', '2026-03-16'))
      .toMatchObject({ contract_expired: true, annual: { allocated_hours: 0, period_start: null } });
  });

  it('available = balance − pending: 취소된 SUBMITTED·APPROVED·창 밖 신청은 pending 이 아니다', async () => {
    const p = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedRequest(p, '2025-06-01', 4, 'SUBMITTED');
    await seedRequest(p, '2025-06-02', 8, 'SUBMITTED', true);
    await seedRequest(p, '2025-06-03', 8, 'APPROVED');
    await seedRequest(p, '2026-04-01', 8, 'SUBMITTED');
    expect((await read(p, '2025-06-20')).monthly)
      .toMatchObject({ pending_hours: 4, used_hours: 0, balance_hours: 24, available_hours: 20 });
  });

  it('저장 부여 시간이 계산과 다르거나 계산에 없는 날이면 그 부여와 응답에 mismatch:true, 잔여는 저장값', async () => {
    const m = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(m, '2025-04-15', 4, env.seed.branchAId);
    await seedAccrual(m, '2025-04-20', 8, env.seed.branchAId);
    const b = await read(m, '2025-06-20');
    expect(b.mismatch).toBe(true);
    expect(b.grants.filter((g) => g.status === 'FINAL').map((g) => [g.grant_date, g.hours, g.mismatch]))
      .toEqual([['2025-04-15', 4, true], ['2025-04-20', 8, true]]);
    expect(b.monthly?.allocated_hours).toBe(28);
  });

  it('모드 OFF 회사: 버킷 null·grants 빈 배열, policies 에 법정 정책·관리자 전용 유형이 없다', async () => {
    const polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    const legacy = crypto.randomUUID();
    const strike = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to) VALUES
      ($1, $3, NULL, 'LEGACY_B', '경조사', '{}'::jsonb, '2020-01-01', NULL), ($2, $3, NULL, 'STRIKE_EXCLUDED', '쟁의', '{}'::jsonb, '2020-01-01', NULL)`,
    [legacy, strike, env.seed.companyBId]);
    await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId, memberId: env.seed.memberBId });
    const res = await getMine(hrRequest(env, 'hr/me/leave-balance?as_of=2025-06-20', undefined,
      { token: env.tokenB, company: env.seed.companyBId }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ mode: 'OFF', monthly: null, annual: null, grants: [], mismatch: false });
    const ids = body.policies.map((p: { id: string }) => p.id);
    expect(ids).toContain(legacy);
    for (const hiddenId of [strike, polB.annual, polB.monthly]) expect(ids).not.toContain(hiddenId);
  });
});
```

### §2 새 파일 src/server/hr/leave/balance.ts

내보내는 것과 규칙(아래 밖의 내보내기·인자 추가 금지):

```ts
export interface BucketBalance {
  policy_id: string; allocated_hours: number; adjusted_hours: number; used_hours: number; pending_hours: number;
  balance_hours: number; available_hours: number; period_start: string | null; period_end: string | null;
}
export interface GrantView {
  bucket: LeaveBucket; grant_date: string; expire_date: string; hours: number; basis: string;
  status: 'FINAL' | 'PROJECTED'; mismatch: boolean;
}
export interface LeaveBalance {
  employee_id: string; as_of: string; today: string; mode: LeaveMode; hired_on: string; last_day: string | null;
  last_day_source: LastDaySource | null; contract_expired: boolean; mismatch: boolean;
  monthly: BucketBalance | null; annual: BucketBalance | null; grants: GrantView[];
}
export interface PolicyView { id: string; code: string; name: string; accrual: string | null }
export async function readLeaveBalance(client: PoolClient, companyId: string, employeeId: string, asOf: string, today: string): Promise<LeaveBalance>;
export async function readRequestablePolicies(client: PoolClient, companyId: string, employeeId: string, asOf: string, mode: LeaveMode): Promise<PolicyView[]>;
```

readLeaveBalance 순서(바꾸지 않는다):
1. `readLeaveEmployees(client, companyId, { employeeId })` 를 지금 RLS 그대로 부른다. 0건이면 `throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다')`.
2. `const settings = await readLeaveSettings(client, companyId)`.
3. 나머지는 전부 `withCompanyWide(client, async () => …)` 안에서 한다. 먼저 같은 직원을 `readLeaveEmployees` 로 다시 읽어 emp 로 쓴다(옛 지점 계약까지 보이게).
4. 머리 값: employee_id·as_of·today·mode·hired_on·last_day·last_day_source 는 emp·인자 그대로, `contract_expired = emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today`.
5. mode 가 'OFF' 이거나 policies.annual·monthly 중 하나라도 null 이면 `{ ...머리, mismatch: false, monthly: null, annual: null, grants: [] }` 를 돌려준다.
6. 세 쿼리를 차례로(같은 client 에서 Promise.all 금지) 읽는다. 정책 id 배열 `ids = [annual, monthly]`:
   - 원장: `SELECT leave_policy_id, event_type, units::float8 AS units, to_char(event_date, 'YYYY-MM-DD') AS event_date FROM app.leave_ledger WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = ANY($3::uuid[])`
   - 부여 기록: `SELECT leave_policy_id, basis, to_char(grant_date, 'YYYY-MM-DD') AS grant_date, to_char(expire_date, 'YYYY-MM-DD') AS expire_date, granted_hours FROM app.leave_entitlement_check WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL AND leave_policy_id = ANY($3::uuid[])`
   - 대기 신청: `SELECT leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, units::float8 AS units FROM app.leave_request WHERE company_id = $1 AND employee_id = $2 AND status = 'SUBMITTED' AND cancelled_at IS NULL AND leave_policy_id = ANY($3::uuid[])`
7. `computed = employeeGrants(emp, settings.mode, asOf)`, `windows = leaveWindows(emp.hired_on, computed, asOf)`. `inWin(w, d) = w !== null && w.from <= d && d <= w.to`.
8. 버킷 둘(MONTHLY → policies.monthly·windows.monthly, ANNUAL → policies.annual·windows.annual)마다:
   - FINAL 부여 = 그 정책의 부여 기록 중 `inWin(w, grant_date) && grant_date <= asOf`. hours = granted_hours, basis = 기록값. `mismatch = computed 에 같은 bucket·grantDate 가 없거나 grantHours(g) !== granted_hours`.
   - PROJECTED 부여 = `emp.status !== 'TERMINATED'` 일 때만, computed 중 그 bucket 이고 `inWin(w, grantDate)` 이고 같은 grant_date 의 FINAL 이 없는 것. hours = grantHours(g), basis = g.basis, mismatch false. projected 합 = 이 hours 합.
   - allocated = 그 정책 원장 중 inWin(w, event_date) 이고 `event_date <= asOf` 인 ACCRUAL units 합 + projected 합.
   - adjusted = 창 안 ADJUST units 합(날짜 무관), used = −(창 안 USE units 합 — 역분개 양수 포함).
   - pending = 그 정책 대기 신청 중 inWin(w, starts_on) 인 units 합.
   - balance = allocated + adjusted − used, available = balance − pending, period_start·period_end = w 의 from·to(없으면 null). w 가 null 이면 모든 합이 0 이다.
9. grants = 두 버킷의 FINAL + PROJECTED 를 grant_date 오름차순(같으면 MONTHLY 먼저). 응답 `mismatch = grants.some((g) => g.mismatch)`.

readRequestablePolicies(본인 응답 전용, 지금 RLS 그대로):

```sql
SELECT p.id, p.code, p.name, p.accrual_rule->>'accrual' AS accrual
FROM app.leave_policy p JOIN app.employee e ON e.company_id = p.company_id AND e.id = $2
WHERE p.company_id = $1 AND p.cancelled_at IS NULL AND p.valid_from <= $3::date
  AND (p.valid_to IS NULL OR p.valid_to >= $3::date) AND (p.branch_id IS NULL OR p.branch_id = e.branch_id)
ORDER BY p.code, p.id
```

그 뒤 두 가지를 뺀다: ① mode 가 'OFF' 이고 accrual 이 'STATUTORY_ANNUAL'·'STATUTORY_MONTHLY' 인 행 ② `normalizeLeaveType(code) !== null && !isRequestableLeaveType(code)` 인 행(관리자 전용 유형). 모르는 코드와 법정 코드는 남긴다.

- import: `LeaveBucket`·`LeaveMode`(@/lib/hr/leaveEntitlement), `isRequestableLeaveType`·`normalizeLeaveType`(@/lib/hr/leaveTypes), `HttpError`(@/server/http/errors), `readLeaveEmployees`·`withCompanyWide`·`LastDaySource`(./employees), `employeeGrants`·`grantHours`·`leaveWindows`·`LeaveWindow`(./grants), `readLeaveSettings`(./settings).
- 날짜는 SQL 에서 to_char 문자열로 읽는다. 배열 끝 원소는 인덱스로 읽는다(tsconfig ES2017, `.at()` 금지).

### §3 라우트 두 개(새 파일)

- src/app/api/v2/hr/me/leave-balance/route.ts — src/app/api/v2/hr/me/attendance/route.ts:18-25 모양: `export const GET = hrRoute(defineRoute({ method: 'GET', readOnly: true, successStatus: 200, schema: z.object({ as_of: date.optional() }).strict(), handler }))`. handler: `today = todayKst()`, `asOf = ctx.input.as_of ?? today`, `employeeId = await findSelfEmployeeId(ctx.client, ctx.companyId, ctx.memberId)`, `balance = await readLeaveBalance(ctx.client, ctx.companyId, employeeId, asOf, today)`, `return { ...balance, policies: await readRequestablePolicies(ctx.client, ctx.companyId, employeeId, asOf, balance.mode) }`. action·resourceType 을 주지 않는다(권한 없는 직원도 본인 것은 본다).
- src/app/api/v2/hr/leave-balance/route.ts — `hrRoute(defineRoute({ method: 'GET', readOnly: true, successStatus: 200, action: 'read', resourceType: 'leave_ledger', schema: z.object({ employee_id: uuid, as_of: date.optional() }).strict(), handler }))`. handler 는 `readLeaveBalance(ctx.client, ctx.companyId, ctx.input.employee_id, ctx.input.as_of ?? today, today)` 를 그대로 돌려준다(policies 없음).
- `uuid`·`date`·`hrRoute` 는 @/server/hr/w4/schema, `findSelfEmployeeId` 는 @/server/hr/w4/selfAttendance, `todayKst` 는 @/server/time/kstDate 에서 가져온다. 라우트에서 catch 로 err.message 를 응답에 넣지 않는다(error-leak-guard).

### §4 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR155-LVE.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 owns 네 파일 줄 수(전부 200 이하) ④ "남은 막음" 표 — 없음.
- 아래 커밋을 한 번 한다(owns 네 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR155 연차 잔여 조회 — 기간 창 합계·PROJECTED·mismatch·contract_expired, 본인 GET·관리자 GET"

## 허용

- §1 시험, §2 모듈, §3 라우트 두 개 새로 만들기, REPORT 쓰기, §4 의 커밋 한 번.

## 금지

- 1단계(지금 RLS 로 직원 확인)를 빼고 처음부터 withCompanyWide 로 읽는 것 금지 — 다른 지점·다른 회사 직원이 404 가 아니게 된다. 관리자 라우트의 action·resourceType 을 빼는 것 금지.
- 본인 라우트 schema 에 employee_id·branch_id 를 받는 것 금지(남의 잔여를 보게 된다). `.strict()` 를 빼는 것 금지.
- 잔여 계산에 창 밖 원장·대기 신청을 더하는 것, TERMINATED 직원에게 PROJECTED 를 더하는 것, mismatch 를 계산값으로 덮어 저장값을 버리는 것 금지. 원장·부여 기록에 쓰는 것 금지(이 계약은 읽기만 한다).
- api/v2/engines/attendance/leave-balances 라우트 수정 금지(SPEC §4 — 그대로 둔다). src/server/hr/leave/grants.ts·settings.ts·employees.ts·tests/pg/fixtures/pg_leave_accrual_fixture.ts 수정 금지(앞 조각).
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지.
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
