---
intent: "PGR158-LVG: PG 연차(설계 pg-leave-accrual SPEC §9 조각 G 의 앞 절반 G1) — 범용 전이·취소에 선택 훅 2개(afterTransition·beforeCancel)를 더하고 법정 정책 휴가 신청에만 requestRules 를 건다. 제출은 단위·사용 기간 창·마감·available 0 이상, 승인은 지점 일치·창·balance 이내·마감 확인 뒤 같은 트랜잭션에서 USE 1행(writeLeave), 승인 휴가 취소는 마감 확인 뒤 역분개 1행(지우지 않음). 비법정 정책·근태 run 은 지금과 같다"
risk: high
owns:
  - src/server/resources/types.ts
  - src/app/api/v2/r/[resource]/[id]/transition/route.ts
  - src/app/api/v2/r/[resource]/[id]/cancel/route.ts
  - src/server/resources/domains/hr_approval_hr2.ts
  - src/server/hr/leave/requestRules.ts
  - tests/pg/pg_leave_request_rules.test.ts
  - REPORT_PGR158-LVG.md
owns_source: "클로드 확인(A:/lanes/pgr156-lvf ff7f6b60 + lane/pgr154-lvd 9b7ee5ea + lane/pgr155-lve 536d4f9c, 11-21). 전제: D(PGR154)·E(PGR155)·F(PGR156)를 한 레인에 합친 뒤 디스패치한다 — 셋은 840a19cb 에서 갈라진 형제이고 겹치는 파일이 없다, 레인 기준 해시는 클로드가 정한다. 훅 자리 transition/route.ts:102 와 :103 사이(UPDATE 성공 뒤), cancel/route.ts:73 과 :74 사이(buildCancel 앞), ResourceDef types.ts:4-29, 훅 모양은 SPEC §5 그대로(afterTransition(ctx, row, from, to)·beforeCancel(ctx, id)). buildTransition·buildCancel sql.ts:113-124·126-136(바꾸지 않음). 범용 전이·취소를 직접 import 하는 PG 시험 22개는 verify 에 넣었고 시험 준비 9개(tests/pg/fixtures/pgr3_1_client·pgr3_2_seed·pgr3_3_flow·pgr3_4_flow·pgr3_5_api·pgr3_7_helper·pgr3_8_helper·pgr7_approval_fixtures·pgr8_r1_fixture)는 grep 으로 확인했다. leaveRequestsResource hr_approval_hr2.ts:17-44, leaveLedgersResource :47-56(listColumns :53 에 reason 을 더한다, 0073_leave_accrual.sql:28 열 있음). writeLeave src/server/engines/attendance/write.ts:31-55, LeaveRow src/server/engines/attendance/types.ts:48-56. readLeaveBalance(client, companyId, employeeId, asOf, today) E 의 src/server/hr/leave/balance.ts:33-139(방식 끔이면 버킷 null, 창 없으면 period null, 원장 읽기는 withCompanyWide), BucketBalance balance.ts:9-12. readStatutoryPolicies settings.ts:55-61, readLeaveEmployees employees.ts:55-62(statuses 없으면 전부). lockAttendance src/server/hr/w4/schema.ts:52-54, 잠금 트리거 0015_attendance.sql:20-46. app.leave_period_closed 0073_leave_accrual.sql:119-130, 게시 휴가 가드 0073:103-116(역분개 없는 USE 가 있으면 leave_request UPDATE 를 23514 로 막음 — 그래서 USE 는 전이 UPDATE 뒤, 역분개는 취소 UPDATE 앞), leave_ledger_single_reversal 0073:32-33, leave_request_single_use 0015:15-16, append_only_leave 0001_init.sql:4269. defineRoute 오류 변환 src/server/http/defineRoute.ts:166-173(42501 은 403, HttpError 그대로, 23514 는 409 CONFLICT), 실패하면 ROLLBACK :187-192. 시험 준비 tests/pg/fixtures/pg_leave_accrual_fixture.ts(seedLeaveEmployee 기본 지점 branchA·회원 없음, 법정 정책 valid_from 2000-01-01), hrRequest tests/pg/fixtures/w4_h_env.ts:12-20, 권한 시드 tests/pg/fixtures/seed.ts:86-95."
tests_checked:
  - "tests/pg/fixtures 시험 준비 9개(pgr3_1_client·pgr3_2_seed·pgr3_3_flow·pgr3_4_flow·pgr3_5_api·pgr3_7_helper·pgr3_8_helper·pgr7_approval_fixtures·pgr8_r1_fixture)가 범용 전이·취소를 부른다 — 훅은 leaveRequestsResource 만 채우므로 그 시험들(pgr3_2_flow·pgr3_3_flow_stock·pgr3_3_flow_subcontract·pgr3_3_flow_logistics·pgr3_5_flow·pgr3_1_flows 등)의 동작은 같다. 병합 전 전체 하네스가 덮는다(고치지 않음)"
  - "tests/pg/pgr3_0_sql.test.ts — sql.ts 를 바꾸지 않아 영향 없음(확인만)"
  - "tests/pg/pgr3_7_hr_flow.test.ts·pgr3_7_approval_flow.test.ts·pgr5_attendance_flow.test.ts·w4_h_attendance_leave.test.ts — 비법정 정책만 쓴다. 동작이 같아야 한다(verify 에 넣음, 고치지 않음)"
  - "tests/pg/pgr3_7_registry.test.ts — listColumns 가 실제 열인지(:74-90)와 민감 열 정규식(:22, reason 은 해당 없음)을 본다(verify 에 넣음, 고치지 않음)"
  - "src/components/hr/LeaveSummaryCards.tsx:9-10 ledgerSchema 는 strict 가 아니라 leave-ledgers 목록의 reason 열 추가에 영향 없음(확인만)"
  - "plan-lint 의 기본 이름(route·types) 일치 시험은 위 목록으로 확인했다(정보)"
verify: npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts src/server/modules/routeModuleMap.registered.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveTypes.test.ts src/lib/hr/leaveTypes.attendance.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_request_rules.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/pgr3_7_approval_flow.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_0_registry.test.ts tests/pg/pgr3_z_registry.test.ts tests/pg/sensitive_columns_registry.test.ts tests/pg/no-firebase.test.ts tests/pg/pgr123_production_start.test.ts tests/pg/pgr138_delegation_self.test.ts tests/pg/pgr3_0_items.test.ts tests/pg/pgr3_0_items_race.test.ts tests/pg/pgr3_0_parties.test.ts tests/pg/pgr3_0_security.test.ts tests/pg/pgr3_0b_readonly.test.ts tests/pg/pgr3_0c_params.test.ts tests/pg/pgr3_6_flow.test.ts tests/pg/pgr3_9_flow.test.ts tests/pg/pgr3_9_sec29_readonly.test.ts tests/pg/pgr8_r4_privacy_support.test.ts tests/pg/pgr8_r5_finance.test.ts tests/pg/w4_f_period.test.ts tests/pg/w4_h_staff_management.test.ts tests/pg/w4_l_atomicity.test.ts tests/pg/w4_l_parcel_freight.test.ts tests/pg/w4_purchase_requisition.test.ts tests/pg/w4_qms_spec_ncr_capa.test.ts tests/pg/w4_quality_claims.test.ts tests/pg/w4_t_edi.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_accrual_cron.test.ts && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/route-params-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR158-LVG — 법정 연차 신청 규칙(제출·승인·취소)과 범용 전이·취소 훅

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §1(단위)·§5(신청 규칙·훅·승인 휴가 취소)·§8 G·§9 G. 사장님 승인 11-20 21:50(SPEC §10-1 법정 최소 정확히).
순서: D(PGR154)·E(PGR155)·F(PGR156)를 합친 레인 → 이 계약(G1) → PGR159-LVG2(G2, 본인 신청·조회·철회). 이 계약은 본인 경로를 만들지 않는다.
i18n: 화면 문구(t())를 만들지 않는다 — 해당 없음. 오류 메시지는 서버 응답 문자열이다.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_request_rules.test.ts

아래를 그대로 만든다. §2·§3 전에는 훅이 없어 거부가 200 으로 지나가고 승인해도 USE 가 생기지 않으므로 6개 시험이 모두 빨갛다. `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_request_rules.test.ts` 를 한 번 돌려 실패 수를 REPORT ①에 적는다. 시험 순서를 바꾸지 않는다(6번째 시험이 2025-10 PAYROLL 마감을 만든다).

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as runRoute } from '../../src/app/api/v2/engines/attendance/run/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { GET as listResource } from '../../src/app/api/v2/r/[resource]/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLedger, seedLegacyPolicy, seedSetting,
  seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

type Opt = { token?: string; company?: string; branch?: string; key?: string };

describe('PGR158 법정 연차 신청 규칙', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let polB: { annual: string; monthly: string };
  let legacy: string;
  let branch2: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const lockMonth = (month: string, moduleType: string) => env.admin.query(`INSERT INTO app.module_closing_lock
    (id, company_id, branch_id, module_type, lock_year_month, is_locked) VALUES ($1, $2, NULL, $3, $4, true)`,
  [crypto.randomUUID(), env.seed.companyAId, moduleType, month]);
  const newEmployee = () => seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  const seedRequest = async (employeeId: string, policyId: string, startsOn: string, endsOn: string, units: string, status: string,
    o: { branchId?: string | null; companyId?: string } = {}) => (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
  [o.companyId ?? env.seed.companyAId, o.branchId === undefined ? env.seed.branchAId : o.branchId, `LR-${crypto.randomUUID()}`,
    employeeId, policyId, startsOn, endsOn, units, status])).rows[0].id as string;
  const move = (id: string, from: string, to: string, o: Opt = {}) => transitionResource(
    hrRequest(env, `r/leave-requests/${id}/transition`, { from, to }, o), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const cancel = (id: string, reason: string, o: Opt = {}) => cancelResource(
    hrRequest(env, `r/leave-requests/${id}/cancel`, { reason }, o), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const stateOf = async (id: string) => (await env.admin.query(`SELECT status, cancelled_at IS NOT NULL AS cancelled
    FROM app.leave_request WHERE id = $1`, [id])).rows[0];
  const ledgerOf = async (requestId: string) => (await env.admin.query(`SELECT id, event_type, units::text AS units,
      to_char(event_date, 'YYYY-MM-DD') AS event_date, reversal_of_id, idempotency_key, branch_id, leave_policy_id, source_type, reason
    FROM app.leave_ledger WHERE source_id = $1 ORDER BY created_at, id`, [requestId])).rows;
  const ledgerCount = async () => (await env.admin.query('SELECT count(*)::int AS n FROM app.leave_ledger')).rows[0].n as number;
  const monthly = async (employeeId: string, asOf: string) =>
    (await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, employeeId, asOf, asOf))).monthly;

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_G2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    legacy = await seedLegacyPolicy(env);
    await lockMonth('2025-09-01', 'ATTENDANCE');
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('제출: 단위·창·마감·잔여 위반은 400/409·상태 DRAFT·원장 그대로, 방식 끔 회사(B) 법정은 409, 잔여 딱 맞음·비법정은 200', async () => {
    const emp = await newEmployee();
    const before = await ledgerCount();
    const cases: [string, string, string, string, number, string][] = [
      [pol.monthly, '2025-06-20', '2025-06-20', '4.5', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-20', '2025-06-20', '9', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-23', '2025-06-24', '12', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2025-06-23', '2025-06-24', '24', 400, 'LEAVE_UNITS_INVALID'],
      [pol.monthly, '2026-03-13', '2026-03-16', '16', 409, 'LEAVE_CROSSES_GRANT_PERIOD'],
      [pol.annual, '2025-06-20', '2025-06-20', '8', 409, 'LEAVE_CROSSES_GRANT_PERIOD'],
      [pol.monthly, '2025-09-10', '2025-09-10', '8', 409, 'LEAVE_PERIOD_CLOSED'],
      [pol.monthly, '2025-06-23', '2025-06-26', '32', 409, 'LEAVE_BALANCE_INSUFFICIENT'],
    ];
    for (const [policyId, startsOn, endsOn, units, status, errorCode] of cases) {
      const id = await seedRequest(emp, policyId, startsOn, endsOn, units, 'DRAFT');
      const res = await move(id, 'DRAFT', 'SUBMITTED');
      expect([res.status, await code(res)], `${startsOn} ${units}`).toEqual([status, errorCode]);
      expect(await stateOf(id)).toMatchObject({ status: 'DRAFT', cancelled: false });
    }
    const empB = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', companyId: env.seed.companyBId });
    const idB = await seedRequest(empB, polB.monthly, '2025-06-20', '2025-06-20', '8', 'DRAFT', { companyId: env.seed.companyBId, branchId: null });
    const resB = await move(idB, 'DRAFT', 'SUBMITTED', { token: env.tokenB, company: env.seed.companyBId });
    expect([resB.status, await code(resB)]).toEqual([409, 'INVALID_LEAVE_POLICY']);
    expect(await stateOf(idB)).toMatchObject({ status: 'DRAFT' });
    const ok = await seedRequest(emp, pol.monthly, '2025-06-23', '2025-06-25', '24', 'DRAFT');
    expect((await move(ok, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await stateOf(ok)).toMatchObject({ status: 'SUBMITTED' });
    expect(await monthly(emp, '2025-06-23')).toMatchObject({ balance_hours: 24, pending_hours: 24, available_hours: 0 });
    const old = await seedRequest(emp, legacy, '2025-09-10', '2025-09-10', '1.2500', 'DRAFT');
    expect((await move(old, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await ledgerCount()).toBe(before);
  });

  it('승인: 법정은 같은 트랜잭션에서 USE 1행(−units·키 attendance:leave)·잔여 감소, 다시 승인 409, 이어서 근태 run 은 0행', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    const res = await move(id, 'SUBMITTED', 'APPROVED');
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe('APPROVED');
    const rows = await ledgerOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event_type: 'USE', units: '-8.0000', event_date: '2025-06-20', reversal_of_id: null,
      idempotency_key: `attendance:leave:${id}`, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      source_type: 'LEAVE_REQUEST', reason: null });
    expect(await monthly(emp, '2025-06-20')).toMatchObject({ allocated_hours: 24, used_hours: 8, balance_hours: 16, pending_hours: 0 });
    const again = await move(id, 'SUBMITTED', 'APPROVED');
    expect([again.status, await code(again)]).toEqual([409, 'INVALID_STATE']);
    const run = await runRoute(hrRequest(env, 'engines/attendance/run', { starts_on: '2025-06-20', ends_on: '2025-06-20', employee_id: emp }));
    expect(run.status).toBe(200);
    expect(await run.json()).toMatchObject({ written_leave_entries: 0 });
    expect(await ledgerOf(id)).toHaveLength(1);
  });

  it('승인 거부: 마감 월·지점 불일치(다른 지점·지점 없음)·창 넘김 409, 권한 없음 403, 남의 회사 404 — 상태 SUBMITTED·원장 0', async () => {
    const emp = await newEmployee();
    const cases: [string, string, string, string | null, string][] = [
      ['2025-09-10', '2025-09-10', '8', env.seed.branchAId, 'LEAVE_PERIOD_CLOSED'],
      ['2025-06-20', '2025-06-20', '8', branch2, 'LEAVE_SCOPE_MISMATCH'],
      ['2025-06-20', '2025-06-20', '8', null, 'LEAVE_SCOPE_MISMATCH'],
      ['2026-03-13', '2026-03-16', '16', env.seed.branchAId, 'LEAVE_CROSSES_GRANT_PERIOD'],
    ];
    for (const [startsOn, endsOn, units, branchId, errorCode] of cases) {
      const id = await seedRequest(emp, pol.monthly, startsOn, endsOn, units, 'SUBMITTED', { branchId });
      const res = await move(id, 'SUBMITTED', 'APPROVED');
      expect([res.status, await code(res)], `${startsOn} ${branchId}`).toEqual([409, errorCode]);
      expect(await stateOf(id)).toMatchObject({ status: 'SUBMITTED', cancelled: false });
      expect(await ledgerOf(id)).toHaveLength(0);
    }
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED', { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(403);
    expect((await move(id, 'SUBMITTED', 'APPROVED', { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect(await stateOf(id)).toMatchObject({ status: 'SUBMITTED' });
    expect(await ledgerOf(id)).toHaveLength(0);
  });

  it('승인: 다른 SUBMITTED 는 막지 않고, 승인분 잔여를 넘으면 409·원장 0, 비법정 승인은 원장 0행(근태 run 몫)', async () => {
    const emp = await newEmployee();
    const a = await seedRequest(emp, pol.monthly, '2025-06-23', '2025-06-24', '16', 'SUBMITTED');
    const b = await seedRequest(emp, pol.monthly, '2025-06-25', '2025-06-26', '16', 'SUBMITTED');
    expect((await move(a, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    const res = await move(b, 'SUBMITTED', 'APPROVED');
    expect([res.status, await code(res)]).toEqual([409, 'LEAVE_BALANCE_INSUFFICIENT']);
    expect(await stateOf(b)).toMatchObject({ status: 'SUBMITTED' });
    expect(await ledgerOf(b)).toHaveLength(0);
    expect(await monthly(emp, '2025-06-23')).toMatchObject({ used_hours: 16, balance_hours: 8, pending_hours: 16, available_hours: -8 });
    const old = await seedRequest(emp, legacy, '2025-06-30', '2025-06-30', '1.0000', 'SUBMITTED');
    expect((await move(old, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    expect(await ledgerOf(old)).toHaveLength(0);
  });

  it('승인 휴가 취소: 역분개 +units 1행(키 reversal:USE id·사유)·잔여 복구, 같은 키 재요청 200·새 키 409, 남의 회사 404·권한 없음 403 — 행 2', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    expect((await cancel(id, '남의 회사', { token: env.tokenB, company: env.seed.companyBId })).status).toBe(404);
    expect((await cancel(id, '권한 없음', { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(403);
    expect(await ledgerOf(id)).toHaveLength(1);
    const key = crypto.randomUUID();
    const res = await cancel(id, '일정 변경', { key });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id, status: 'APPROVED', cancel_reason: '일정 변경' });
    const rows = await ledgerOf(id);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ event_type: 'USE', units: '8.0000', event_date: '2025-06-20', reversal_of_id: rows[0].id,
      idempotency_key: `reversal:${rows[0].id}`, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      source_type: 'LEAVE_REQUEST', reason: '일정 변경' });
    expect(await monthly(emp, '2025-06-20')).toMatchObject({ used_hours: 0, balance_hours: 24 });
    expect((await cancel(id, '일정 변경', { key })).status).toBe(200);
    const again = await cancel(id, '다시 취소');
    expect([again.status, await code(again)]).toEqual([409, 'ALREADY_CANCELLED']);
    expect(await ledgerOf(id)).toHaveLength(2);
    const list = await listResource(hrRequest(env, `r/leave-ledgers?source_id=${id}`), { params: Promise.resolve({ resource: 'leave-ledgers' }) });
    expect(list.status).toBe(200);
    const listed = (await list.json()).rows as { reason: string | null }[];
    expect(listed).toHaveLength(2);
    expect(listed.map((r) => r.reason)).toEqual(expect.arrayContaining([null, '일정 변경']));
  });

  it('취소 거부: 마감 월은 409 LEAVE_PERIOD_CLOSED·역분개 0·미취소, 비법정 게시 휴가는 409 그대로, USE 없는 법정 제출 건은 200·원장 0', async () => {
    const emp = await newEmployee();
    const id = await seedRequest(emp, pol.monthly, '2025-10-15', '2025-10-15', '8', 'SUBMITTED');
    expect((await move(id, 'SUBMITTED', 'APPROVED')).status).toBe(200);
    await lockMonth('2025-10-01', 'PAYROLL');
    const closed = await cancel(id, '마감 뒤 취소');
    expect([closed.status, await code(closed)]).toEqual([409, 'LEAVE_PERIOD_CLOSED']);
    expect(await ledgerOf(id)).toHaveLength(1);
    expect(await stateOf(id)).toMatchObject({ status: 'APPROVED', cancelled: false });
    const old = await seedRequest(emp, legacy, '2025-06-30', '2025-06-30', '1.0000', 'APPROVED');
    await seedLedger(env, { employeeId: emp, policyId: legacy, eventType: 'USE', units: '-1.0000', eventDate: '2025-06-30',
      sourceType: 'LEAVE_REQUEST', sourceId: old });
    const posted = await cancel(old, '게시 휴가 취소');
    expect([posted.status, await code(posted)]).toEqual([409, 'CONFLICT']);
    expect(await ledgerOf(old)).toHaveLength(1);
    expect(await stateOf(old)).toMatchObject({ status: 'APPROVED', cancelled: false });
    const sub = await seedRequest(emp, pol.monthly, '2025-06-20', '2025-06-20', '8', 'SUBMITTED');
    expect((await cancel(sub, '제출 철회')).status).toBe(200);
    expect(await ledgerOf(sub)).toHaveLength(0);
    expect(await stateOf(sub)).toMatchObject({ status: 'SUBMITTED', cancelled: true });
  });
});
```

입력 변형별 기대값(위 시험이 고정한다, 입사 2025-03-15·월차 창 2025-03-15~2026-03-14·연차 창 없음):

| 경우 | 제출(DRAFT→SUBMITTED) | 승인(SUBMITTED→APPROVED) |
|---|---|---|
| 4.5시간·하루 9시간·2일 12시간·2일 24시간 | 400 LEAVE_UNITS_INVALID | (제출에서 걸러짐) |
| 2026-03-13~16(창 끝 넘김)·연차 정책(창 없음) | 409 LEAVE_CROSSES_GRANT_PERIOD | 409 LEAVE_CROSSES_GRANT_PERIOD |
| 2025-09(ATTENDANCE 마감)·2025-10(PAYROLL 마감) | 409 LEAVE_PERIOD_CLOSED | 409 LEAVE_PERIOD_CLOSED |
| 잔여 24·대기 포함 32시간 | 409 LEAVE_BALANCE_INSUFFICIENT | 승인분만 본다: 남은 8 에 16시간이면 409 |
| 방식 끔 회사의 법정 정책 | 409 INVALID_LEAVE_POLICY | 409 INVALID_LEAVE_POLICY |
| 요청 지점 ≠ 직원 지점(다른 지점·지점 없음) | 검사 안 함 | 409 LEAVE_SCOPE_MISMATCH |
| 비법정 정책 | 지금과 같다(마감 달도 200) | 200·원장 0행(근태 run 이 쓴다) |

### §2 새 파일 src/server/hr/leave/requestRules.ts — 그대로 만든다

```ts
import type { PoolClient } from 'pg';
import { countDaysBetweenInclusive } from '@/lib/hr/leaveEntitlement';
import type { LeaveRow } from '@/server/engines/attendance/types';
import { writeLeave } from '@/server/engines/attendance/write';
import { lockAttendance } from '@/server/hr/w4/schema';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { type BucketBalance, readLeaveBalance } from './balance';
import { readLeaveEmployees } from './employees';
import { readStatutoryPolicies } from './settings';

// 법정 정책(SPEC §1) 휴가 신청의 제출·승인·취소 규칙(SPEC §5). 비법정 정책은 아무것도 하지 않는다 — 근태 run 이 지금처럼 원장에 쓴다.
type Bucket = 'monthly' | 'annual';
interface LeaveRequestRow extends LeaveRow { cancelled: boolean }

const insufficient = () => new HttpError(409, 'LEAVE_BALANCE_INSUFFICIENT', '남은 연차가 부족합니다');

async function readLeaveRequest(client: PoolClient, companyId: string, id: string): Promise<LeaveRequestRow | null> {
  const r = await client.query<LeaveRequestRow>(
    `SELECT id, employee_id, branch_id, leave_policy_id, units::text AS units,
       to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on,
       cancelled_at IS NOT NULL AS cancelled
     FROM app.leave_request WHERE company_id = $1 AND id = $2 FOR UPDATE`, [companyId, id]);
  return r.rows[0] ?? null;
}

async function statutoryBucket(client: PoolClient, companyId: string, policyId: string): Promise<Bucket | null> {
  const policies = await readStatutoryPolicies(client, companyId);
  if (policyId === policies.monthly) return 'monthly';
  if (policyId === policies.annual) return 'annual';
  return null;
}

/** 하루짜리는 1~8시간, 여러 날은 8의 배수이고 8×달력일수 이하(SPEC §1) */
function validUnits(units: string, startsOn: string, endsOn: string): boolean {
  const hours = Number(units);
  if (!Number.isInteger(hours) || hours <= 0) return false;
  const days = countDaysBetweenInclusive(startsOn, endsOn);
  return days === 1 ? hours <= 8 : hours % 8 === 0 && hours <= 8 * days;
}

/** 잔여는 asOf = starts_on 으로 읽고, 기간 전체가 그 창 안이어야 한다 */
async function bucketFor(client: PoolClient, companyId: string, req: LeaveRow, bucket: Bucket): Promise<BucketBalance> {
  const balance = (await readLeaveBalance(client, companyId, req.employee_id, req.starts_on, todayKst()))[bucket];
  if (!balance) throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
  if (!balance.period_start || !balance.period_end || req.starts_on < balance.period_start || req.ends_on > balance.period_end) {
    throw new HttpError(409, 'LEAVE_CROSSES_GRANT_PERIOD', '휴가 기간이 연차 사용 기간을 벗어납니다');
  }
  return balance;
}

async function assertOpen(client: PoolClient, startsOn: string, endsOn: string): Promise<void> {
  const r = await client.query<{ v: boolean }>('SELECT app.leave_period_closed($1::date, $2::date) AS v', [startsOn, endsOn]);
  if (r.rows[0]?.v === true) throw new HttpError(409, 'LEAVE_PERIOD_CLOSED', '마감한 달의 휴가는 바꿀 수 없습니다');
}

/** SUBMITTED 로 갈 때. 이 신청은 이미 SUBMITTED 라 pending 에 들어 있다 */
export async function assertSubmittable(client: PoolClient, companyId: string, req: LeaveRow): Promise<void> {
  const bucket = await statutoryBucket(client, companyId, req.leave_policy_id);
  if (!bucket) return;
  await lockAttendance(client, companyId);
  if (!validUnits(req.units, req.starts_on, req.ends_on)) {
    throw new HttpError(400, 'LEAVE_UNITS_INVALID', '법정 연차는 하루 1~8시간, 여러 날은 8시간 단위로 신청합니다');
  }
  const balance = await bucketFor(client, companyId, req, bucket);
  await assertOpen(client, req.starts_on, req.ends_on);
  if (balance.available_hours < 0) throw insufficient();
}

/** APPROVED 로 갈 때 — 순서를 바꾸지 않는다(SPEC §5 1~5). pending 은 보지 않는다(승인분만) */
export async function applyApproval(client: PoolClient, companyId: string, req: LeaveRow): Promise<void> {
  const bucket = await statutoryBucket(client, companyId, req.leave_policy_id);
  if (!bucket) return;
  await lockAttendance(client, companyId);
  const [employee] = await readLeaveEmployees(client, companyId, { employeeId: req.employee_id });
  if (!employee || employee.branch_id !== req.branch_id) {
    throw new HttpError(409, 'LEAVE_SCOPE_MISMATCH', '직원과 휴가 신청의 지점이 일치하지 않습니다');
  }
  const balance = await bucketFor(client, companyId, req, bucket);
  if (Number(req.units) > balance.balance_hours) throw insufficient();
  await assertOpen(client, req.starts_on, req.ends_on);
  await writeLeave(client, companyId, req);
}

/** leaveRequestsResource.afterTransition — 범용 전이 UPDATE 가 성공한 뒤 같은 트랜잭션 */
export async function afterLeaveTransition(client: PoolClient, companyId: string, id: string, to: string): Promise<void> {
  if (to !== 'SUBMITTED' && to !== 'APPROVED') return;
  const req = await readLeaveRequest(client, companyId, id);
  if (!req) return;
  if (to === 'SUBMITTED') await assertSubmittable(client, companyId, req);
  else await applyApproval(client, companyId, req);
}

/** leaveRequestsResource.beforeCancel — 법정 정책 승인 휴가의 USE 를 역분개 1행으로 되돌린다(지우지 않는다) */
export async function reverseApprovedLeave(client: PoolClient, companyId: string, id: string, reason: string): Promise<void> {
  await lockAttendance(client, companyId);
  const req = await readLeaveRequest(client, companyId, id);
  if (!req || req.cancelled || !(await statutoryBucket(client, companyId, req.leave_policy_id))) return;
  const use = await client.query<{ id: string }>(
    `SELECT l.id FROM app.leave_ledger l
     WHERE l.company_id = $1 AND l.source_type = 'LEAVE_REQUEST' AND l.source_id = $2 AND l.event_type = 'USE'
       AND l.reversal_of_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM app.leave_ledger r WHERE r.company_id = l.company_id AND r.reversal_of_id = l.id)`,
    [companyId, id]);
  if (!use.rows[0]) return;
  await assertOpen(client, req.starts_on, req.ends_on);
  await client.query(
    `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units, event_type,
       source_type, source_id, reversal_of_id, idempotency_key, reason)
     SELECT company_id, branch_id, employee_id, leave_policy_id, event_date, -units, 'USE', 'LEAVE_REQUEST',
       source_id, id, 'reversal:' || id::text, $3
     FROM app.leave_ledger WHERE company_id = $1 AND id = $2`,
    [companyId, use.rows[0].id, reason]);
}
```

- 원장 읽기에 FOR UPDATE 를 걸지 않는다. 회사 잠금(lockAttendance, 0015 트리거와 같은 키라 다시 잡아도 된다)과 유일 색인 두 개(leave_request_single_use·leave_ledger_single_reversal)가 겹침을 막는다.
- bucketFor 의 두 409: 버킷이 null(방식 끔·법정 정책 없음)이면 INVALID_LEAVE_POLICY, 창이 null(1년 미만의 연차 등)이거나 기간이 창 밖이면 LEAVE_CROSSES_GRANT_PERIOD.
- 승인 USE 는 writeLeave(src/server/engines/attendance/write.ts:31-55)로만 쓴다. 키가 `attendance:leave:<id>` 라 근태 run 은 같은 행을 보고 0을 돌려준다.

### §3 기존 파일 네 개 — 적힌 줄만 바꾼다

1. src/server/resources/types.ts
   - :2 `import type { W4ModuleId } from '@/server/modules/catalog';` 다음 줄에 `import type { RouteContext } from '@/server/http/types';` 를 넣는다.
   - :28 `  selfMemberColumn?: string; // 범용 생성 때 이 열을 요청자 회원 id(ctx.memberId)로 덮어씀(PGR138)` 다음, :29 `}` 앞에 두 줄을 넣는다:

```ts
  afterTransition?: (ctx: RouteContext, row: Record<string, any>, from: string, to: string) => Promise<void>; // 범용 전이 UPDATE 성공 뒤 같은 트랜잭션(PGR158)
  beforeCancel?: (ctx: RouteContext, id: string) => Promise<void>; // 범용 취소 UPDATE 앞, 같은 트랜잭션(PGR158)
```

   - 바꾼 뒤 32줄이다.

2. src/app/api/v2/r/[resource]/[id]/transition/route.ts
   - handler 안 `if (res.rows.length === 0) {` 블록(:86, 409 INVALID_STATE 를 던지는 :97-101)을 닫는 :102 `      }` 다음, :103 `      return toResponseRow(def, res.rows[0]);` 앞에 세 줄을 넣는다:

```ts
      if (def.afterTransition) {
        await def.afterTransition(ctx, res.rows[0], ctx.input.from, ctx.input.to);
      }
```

   - 바꾼 뒤 109줄이다.

3. src/app/api/v2/r/[resource]/[id]/cancel/route.ts
   - handler 안 `if (def.selfMemberColumn) {` 블록(:65)을 닫는 :73 `      }` 다음, :74 `      const { text } = buildCancel(def);` 앞에 한 줄을 넣는다:

```ts
      if (def.beforeCancel) await def.beforeCancel(ctx, id);
```

   - 바꾼 뒤 101줄이다.

4. src/server/resources/domains/hr_approval_hr2.ts
   - :3 `import { f, nullable, noCreate } from './hr_approval_fields';` 다음 줄에 `import { afterLeaveTransition, reverseApprovedLeave } from '@/server/hr/leave/requestRules';` 를 넣는다.
   - `cancellable: true,` 줄은 이 파일에 다섯 곳(:43·:70·:108·:135·:176) 있다. 넣는 자리는 :17 `export const leaveRequestsResource: ResourceDef = {` 안의 것 하나뿐이다 — :42 `  editableStatuses: ['DRAFT'],` 바로 다음 줄 :43 `  cancellable: true,` 다음, :44 `};` 앞(그 아래 :46 이 `// 휴가 잔액은 추가 전용 원장 합계다` 주석). 두 줄을 넣는다:

```ts
  afterTransition: (ctx, row, _from, to) => afterLeaveTransition(ctx.client, ctx.companyId, row.id, to),
  beforeCancel: (ctx, id) => reverseApprovedLeave(ctx.client, ctx.companyId, id, ctx.input.reason),
```

   - leaveLedgersResource 의 :53 listColumns 배열 끝 `'reversal_of_id'` 뒤에 `, 'reason'` 을 더한다(그 줄 하나만 바뀐다).
   - 바꾼 뒤 190줄이다.

### §4 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR158-LVG.md 에 쓴다: ① §1 시험을 §2·§3 전에 돌렸을 때의 실패 수(6개 모두 실패 예상) ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 owns 소스 다섯 파일(types.ts·transition/route.ts·cancel/route.ts·hr_approval_hr2.ts·requestRules.ts) 줄 수(전부 200 이하) ④ 남은 막음: 새 막음 없음 — 한 줄로 "법정 흐름은 PGR156 의 켜기 막음(409 ATTENDANCE_RULE_REQUIRED, src/lib/hr/leaveAttendanceRate.ts:7 시행일 9999-12-31) 뒤에 있다"라고 적는다.
- 아래 커밋을 한 번 한다(owns 여섯 파일 + REPORT, PLAN.md 제외). 커밋 훅(lint-staged)이 끝날 때까지 기다린다:

git commit -m "feat(hr): PGR158 법정 연차 신청 규칙 — 제출 잔여·창·단위·마감 검사, 승인 즉시 USE, 승인 휴가 취소 역분개, 범용 전이·취소 훅"

## 허용

- §1 시험·§2 모듈 새로 만들기, §3 의 적힌 줄 편집, REPORT 쓰기, §4 의 커밋 한 번.

## 금지

- 훅 위치 바꾸기 금지: afterTransition 을 transition/route.ts:83-102 의 UPDATE 앞으로 옮기는 것, beforeCancel 을 cancel/route.ts:74 buildCancel 뒤로 옮기는 것 — 0073_leave_accrual.sql:103-116 가드 때문에 USE 는 전이 뒤, 역분개는 취소 앞이어야 한다.
- applyApproval 의 순서(지점 → 창 → balance → 마감 → writeLeave, SPEC §5)와 assertSubmittable 의 순서(단위 → 창 → 마감 → available) 바꾸기 금지. 승인을 pending 으로 막는 것 금지. 비법정 정책 신청을 검사하거나 차감하는 것 금지.
- src/lib/hr/leaveAttendanceRate.ts:7 '9999-12-31'·PGR156 의 ATTENDANCE_RULE_REQUIRED(src/server/hr/leave/saveSettings.ts)·PGR154 의 skipped_attendance_off(src/server/hr/leave/accrual.ts) 수정·우회 금지. 방식 끔 회사의 법정 신청·승인을 통과시키는 분기 금지. ACCRUAL 행·company_setting 쓰기 금지. 시험에서 vi.mock 으로 상수·readLeaveBalance·readLeaveSettings 를 바꾸는 것 금지(방식은 seedSetting 으로 정한다).
- 역분개를 DELETE·UPDATE 로 하는 것 금지(0001_init.sql:4269 append_only_leave). cancelSetsStatus·cancelStatuses 를 leaveRequestsResource(hr_approval_hr2.ts:17-44)에 더하는 것 금지. db/migrations 수정 금지.
- src/server/hr/leave/balance.ts·settings.ts·employees.ts·grants.ts, src/server/engines/attendance/write.ts:31-55·load.ts, src/server/resources/sql.ts, tests/pg/fixtures 의 모든 파일 수정 금지.
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지.
- `as any` 금지. `--no-verify` 금지. src/server 코드에 t 라는 이름의 함수 호출 금지(scripts/check_i18n.js 동적 t() 검사). 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63, scripts/harness/lint-flat.mjs:8 경고 상한).
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
