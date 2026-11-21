---
intent: "PGR165-LVRULE: 휴가 신청 규칙을 하나로 모은다(완성점검 H1·H5·M10·M13, 결정 D3 본인만 신청). 범용 /api/v2/r/leave-requests 생성은 405 로 막고 DRAFT 수정(updateSchema)을 없앤다. 정책 유효 기간·지점·방식(OFF 면 법정 제외)·신청 가능 유형 검사와 기간·시간 모양 검사를 lib 순수 함수(src/lib/hr/leaveRequestRules.ts) 하나로 모아 본인 신청·범용 제출(assertSubmittable)·신청 가능 정책 목록(readRequestablePolicies)이 같은 함수를 탄다. 본인 신청의 기간·시간 오류는 코드와 문구가 있는 400 으로, 본인 목록은 표시 상태 display_status 를 더한다"
risk: high
owns:
  - src/lib/hr/leaveRequestRules.ts
  - src/lib/hr/leaveRequestRules.test.ts
  - src/server/hr/leave/requestRules.ts
  - src/server/hr/leave/balance.ts
  - src/app/api/v2/hr/me/leave-requests/route.ts
  - src/app/api/v2/r/[resource]/route.ts
  - src/server/resources/types.ts
  - src/server/resources/domains/hr_approval_hr2.ts
  - tests/pg/pg_leave_request_unify.test.ts
  - tests/pg/pgr3_7_hr_flow.test.ts
  - tests/pg/w4_h_attendance_leave.test.ts
  - REPORT_PGR165-LVRULE.md
owns_source: "클로드 확인(레인 lane/pgr164-lvhol, PGR164 agy 커밋 295a509e 위, 11-21). 범용 생성: src/app/api/v2/r/[resource]/route.ts:109 POST, :130-136 readOnly 405 블록(인증 전), :138 defineRoute(action create, schema def.createSchema). src/server/resources/types.ts:29 selfMemberColumn 줄, :14 updateSchema 없으면 PATCH 405(src/app/api/v2/r/[resource]/[id]/route.ts:90-96 METHOD_NOT_ALLOWED). hr_approval_hr2.ts:8-17 leaveRequestCreate(employee_id 를 본문으로 받음), :23 createSchema, :24-27 updateSchema(pick starts_on·ends_on·units), :44 editableStatuses DRAFT. 범용 leave-requests 쓰는 곳(git grep 'leave-requests'): 화면 src/components/hr/HrLeaveFormModal.tsx:24 useV2Mutation 생성(관리자 대리 등록 — H 화면 세션 몫, 이 계약에서 건드리지 않음), src/components/hr/useLeaveDecision.ts:59 전이, me/leave-requests/[id]/cancel/route.ts:24 buildTransition. 시험: tests/pg/pgr3_7_hr_flow.test.ts:36·:47·:61·:73·:85 범용 생성·수정, tests/pg/w4_h_attendance_leave.test.ts:46-56 범용 생성, tests/pg/pg_leave_request_rules.test.ts·pg_leave_cancel_lock_order.test.ts 는 SQL 로 행을 넣고 전이·취소만 쓴다. 본인 신청 src/app/api/v2/hr/me/leave-requests/route.ts:14-15 createSchema refine(문구 없음 — src/server/http/defineRoute.ts:59-61 이 zod 오류를 늘 VALIDATION_ERROR '입력값 검증에 실패했습니다' 로 바꿔 refine 문구는 응답에 닿지 않는다), :19 createMine, :24-33 정책 기간·지점·유형 검사(기간 기준, mode 무시), :34 nextDocumentNo, :42 assertSubmittable, :46-54 listMine(:50 status, cancelled_at IS NOT NULL AS cancelled). 본인 철회 me/leave-requests/[id]/cancel/route.ts:24 는 status 를 CANCELLED 로(cancelled_at 비움), 범용 취소는 cancelled_at 만 채운다(leaveRequestsResource 에 cancelSetsStatus 없음). requestRules.ts:2 countDaysBetweenInclusive import, :11 readStatutoryPolicies import, :35-41 validUnits(법정 8×달력일수), :61-71 assertSubmittable(:62 statutoryBucket, :63 비법정이면 바로 return — 범용 DRAFT→SUBMITTED 는 검사가 0), :74 applyApproval. balance.ts:4 leaveTypes import, :27 PolicyView, :168-188 readRequestablePolicies(SQL 이 asOf 하루 기준 기간·지점 거름, :183-187 mode OFF 법정 제외·유형). 호출부: src/app/api/v2/hr/me/leave-balance/route.ts:21 하나. settings.ts:78 readLeaveSettings(mode 반환). lib: src/lib/hr/leaveTypes.ts:71 normalizeLeaveType·:89 isRequestableLeaveType, :132-152 countLeaveHours(옛 Firestore 경로 — 다른 세션 몫). src/lib/hr/leaveEntitlement.ts:1 LeaveMode, countDaysBetweenInclusive. hr_approval_fields.ts:25-26 f.num 은 음수 문자열도 받는다. DB: db/migrations/0001_init.sql:2032 units 양수 CHECK, :2033 status 5종, :2035 종료일이 시작일 이상 CHECK. 준비물: tests/pg/fixtures/pg_leave_accrual_fixture.ts(createLeaveEnv·inRequest:17·seedBranch:21·seedLeaveEmployee:28·seedStatutoryPolicies:60·seedLegacyPolicy:66·seedSetting:70), tests/pg/fixtures/w4_h_env.ts:12 hrRequest(method 옵션), tests/pg/fixtures/pgr3_7_seed.ts:57 정책 code ANNUAL valid_from 2026-01-01·:119 countRows(adminConfig 로 직접 접속)."
tests_checked:
  - "tests/pg/pg_leave_self_requests.test.ts:84-94 — 400(본문 employee_id·branch_id·종료가 시작 앞·0시간)·403 LEAVE_TYPE_NOT_REQUESTABLE·409 INVALID_LEAVE_POLICY(지난·취소·방식 끔 회사 B)·400 LEAVE_UNITS_INVALID·409 잔여 부족·404. 새 코드도 같은 status·code 를 내야 한다(종료가 시작 앞·0시간 두 줄은 status 만 본다). :106-108 목록은 status·cancelled 칸을 본다 — 지우지 않는다"
  - "tests/pg/pg_leave_request_rules.test.ts:64-91 — 법정 DRAFT→SUBMITTED 400/409 코드와 B 회사 409 INVALID_LEAVE_POLICY, 비법정 legacy(2020-01-01 시작, 지점 없음) 200. 새 정책 검사가 먼저 돌아도 같은 결과여야 한다"
  - "tests/pg/pg_leave_balance.test.ts:55·:153 — policies 의 id 목록. 응답 칸(id·code·name·accrual)은 그대로"
  - "tests/pg/pgr3_1_registry.test.ts:130 — updateSchema 가 없으면 빈 목록으로 통과"
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx — 가짜 API 라 서버 변경과 무관"
verify: npx vitest run src/lib/hr/leaveRequestRules.test.ts src/server/resources/domains/hr_approval_hr2.hooks.test.ts src/components/hr/__tests__/hrLeave.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_request_unify.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pgr3_1_registry.test.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/pgr3_0b_readonly.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR165-LVRULE — 휴가 신청 규칙 하나로

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 두 개
아래 두 파일을 내용 그대로 만든다(이름·단언 그대로). 만든 뒤 §3~§7 전에 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄을 적는다(새 모듈이 없어 import 단계에서 실패하거나 405·display_status 단언에서 실패하는 것이 정상).

#### src/lib/hr/leaveRequestRules.test.ts
```ts
import { describe, expect, it } from 'vitest';
import { policyBlock, requestShapeError, type RequestablePolicy, validStatutoryUnits } from './leaveRequestRules';

const base: RequestablePolicy = { code: 'CUSTOM_X', accrual: null, valid_from: '2025-01-01', valid_to: null, branch_id: null };
const day = { from: '2025-06-20', to: '2025-06-20' };

describe('PGR165 policyBlock — 정책을 이 기간·지점·방식에서 신청할 수 있는가', () => {
  it('유효 기간: 시작 전·끝난 뒤는 INVALID, 끝나는 날 당일은 통과', () => {
    expect(policyBlock(base, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, valid_from: '2025-06-21' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, valid_to: '2025-06-22' }, { from: '2025-06-20', to: '2025-06-23' }, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, valid_to: '2025-06-23' }, { from: '2025-06-20', to: '2025-06-23' }, 'HIRE_DATE', 'b1')).toBeNull();
  });
  it('지점: 정책 지점이 있으면 같은 지점만', () => {
    expect(policyBlock({ ...base, branch_id: 'b2' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, branch_id: 'b1' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, branch_id: 'b1' }, day, 'HIRE_DATE', null)).toBe('INVALID');
  });
  it('방식 OFF 면 법정 정책은 INVALID, 비법정은 통과', () => {
    expect(policyBlock({ ...base, accrual: 'STATUTORY_MONTHLY' }, day, 'OFF', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, accrual: 'STATUTORY_ANNUAL' }, day, 'OFF', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, accrual: 'STATUTORY_MONTHLY' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock(base, day, 'OFF', 'b1')).toBeNull();
  });
  it('관리자 전용 유형은 NOT_REQUESTABLE, 기간이 틀리면 INVALID 가 먼저', () => {
    expect(policyBlock({ ...base, code: 'UNEXCUSED_ABSENCE' }, day, 'HIRE_DATE', 'b1')).toBe('NOT_REQUESTABLE');
    expect(policyBlock({ ...base, code: 'SICK' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, code: 'UNEXCUSED_ABSENCE', valid_from: '2025-07-01' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
  });
});

describe('PGR165 validStatutoryUnits — 법정 연차 시간', () => {
  it('하루는 1~8 정수, 여러 날은 8의 배수이고 8×달력일수 이하', () => {
    expect(validStatutoryUnits('8', '2025-06-20', '2025-06-20')).toBe(true);
    expect(validStatutoryUnits('1', '2025-06-20', '2025-06-20')).toBe(true);
    expect(validStatutoryUnits('9', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('4.5', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('0', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('16', '2025-06-23', '2025-06-24')).toBe(true);
    expect(validStatutoryUnits('12', '2025-06-23', '2025-06-24')).toBe(false);
    expect(validStatutoryUnits('24', '2025-06-23', '2025-06-24')).toBe(false);
    expect(validStatutoryUnits('24', '2025-06-23', '2025-06-25')).toBe(true);
  });
});

describe('PGR165 requestShapeError — 모든 정책의 기간·시간 모양', () => {
  it('종료가 시작 앞이면 LEAVE_RANGE_INVALID', () => {
    expect(requestShapeError('2025-06-23', '2025-06-22', '8')).toBe('LEAVE_RANGE_INVALID');
  });
  it('0 이하·숫자 아님·하루 24시간×달력일수 초과는 LEAVE_UNITS_INVALID', () => {
    expect(requestShapeError('2025-06-23', '2025-06-23', '0')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', '-1')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', 'x')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', '25')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-24', '49')).toBe('LEAVE_UNITS_INVALID');
  });
  it('경계값은 통과', () => {
    expect(requestShapeError('2025-06-23', '2025-06-23', '24')).toBeNull();
    expect(requestShapeError('2025-06-23', '2025-06-24', '48')).toBeNull();
    expect(requestShapeError('2025-06-23', '2025-06-23', '1.5')).toBeNull();
  });
});
```

#### tests/pg/pg_leave_request_unify.test.ts
```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as listMine, POST as postMine } from '../../src/app/api/v2/hr/me/leave-requests/route';
import { PATCH as patchResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { readRequestablePolicies } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedBranch, seedLeaveEmployee, seedLegacyPolicy, seedSetting, seedStatutoryPolicies,
  type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR165 휴가 신청 규칙 하나로', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let legacy: string;
  let branch2: string;
  let self: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const count = async () => (await env.admin.query('SELECT count(*)::int AS n FROM app.leave_request')).rows[0].n as number;
  const seedPolicy = async (policyCode: string, o: { validFrom?: string; validTo?: string; branchId?: string } = {}) => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
      VALUES ($1, $2, $3, $4, $4, '{}'::jsonb, $5, $6)`,
    [id, env.seed.companyAId, o.branchId ?? null, policyCode, o.validFrom ?? '2020-01-01', o.validTo ?? null]);
    return id;
  };
  const seedRequest = async (employeeId: string, policyId: string, status: string, cancelled = false) => (await env.admin.query(
    `INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status,
       cancelled_at, cancelled_by, cancel_reason)
     VALUES ($1, $2, $3, $4, $5, '2025-06-20', '2025-06-20', 2, $6, $7, $8, $9) RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, policyId, status,
      ...(cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])])).rows[0].id as string;
  const move = (id: string, from: string, to: string) => transitionResource(
    hrRequest(env, `r/leave-requests/${id}/transition`, { from, to }), { params: Promise.resolve({ resource: 'leave-requests', id }) });
  const statusOf = async (id: string) => (await env.admin.query('SELECT status FROM app.leave_request WHERE id = $1', [id])).rows[0].status;
  const post = (body: unknown) => postMine(hrRequest(env, 'hr/me/leave-requests', body, { token: env.deniedToken }));

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    branch2 = await seedBranch(env, 'BR_U2');
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    legacy = await seedLegacyPolicy(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('범용 생성은 남의 직원 본문이든 아니든 405 CREATE_NOT_ALLOWED, 행 0', async () => {
    const before = await count();
    const body = { employee_id: self, leave_policy_id: legacy, starts_on: '2025-06-20', ends_on: '2025-06-20', units: '2' };
    const res = await createResource(hrRequest(env, 'r/leave-requests', body), { params: Promise.resolve({ resource: 'leave-requests' }) });
    expect([res.status, await code(res)]).toEqual([405, 'CREATE_NOT_ALLOWED']);
    expect(await count()).toBe(before);
  });

  it('범용 수정은 DRAFT 라도 405 METHOD_NOT_ALLOWED, 값 그대로', async () => {
    const id = await seedRequest(self, legacy, 'DRAFT');
    const res = await patchResource(hrRequest(env, `r/leave-requests/${id}`, { row_version: 1, units: '1' }, { method: 'PATCH' }),
      { params: Promise.resolve({ resource: 'leave-requests', id }) });
    expect([res.status, await code(res)]).toEqual([405, 'METHOD_NOT_ALLOWED']);
    expect((await env.admin.query('SELECT units::text AS u FROM app.leave_request WHERE id = $1', [id])).rows[0].u).toBe('2.0000');
  });

  it('범용 DRAFT→SUBMITTED 도 본인 신청과 같은 정책 검사: 관리자 전용 403, 지난·시작 전·다른 지점 정책 409, 상태 DRAFT 그대로, 유효 비법정은 200', async () => {
    const cases: [string, number, string][] = [
      [await seedPolicy('UNEXCUSED_ABSENCE'), 403, 'LEAVE_TYPE_NOT_REQUESTABLE'],
      [await seedPolicy(`OLD_${crypto.randomUUID()}`, { validTo: '2025-01-31' }), 409, 'INVALID_LEAVE_POLICY'],
      [await seedPolicy(`FUT_${crypto.randomUUID()}`, { validFrom: '2025-07-01' }), 409, 'INVALID_LEAVE_POLICY'],
      [await seedPolicy(`BR2_${crypto.randomUUID()}`, { branchId: branch2 }), 409, 'INVALID_LEAVE_POLICY'],
    ];
    for (const [policyId, status, errorCode] of cases) {
      const id = await seedRequest(self, policyId, 'DRAFT');
      const res = await move(id, 'DRAFT', 'SUBMITTED');
      expect([res.status, await code(res)], errorCode).toEqual([status, errorCode]);
      expect(await statusOf(id)).toBe('DRAFT');
    }
    const ok = await seedRequest(self, legacy, 'DRAFT');
    expect((await move(ok, 'DRAFT', 'SUBMITTED')).status).toBe(200);
    expect(await statusOf(ok)).toBe('SUBMITTED');
  });

  it('본인 신청 모양 오류는 코드 있는 400·행 0: 종료가 시작 앞 LEAVE_RANGE_INVALID, 0시간·하루 24시간 초과 LEAVE_UNITS_INVALID, 이틀 48시간은 201', async () => {
    const before = await count();
    const one = { leave_policy_id: legacy, starts_on: '2025-06-23', ends_on: '2025-06-23', units: '8' };
    const reject = async (body: unknown, errorCode: string) => {
      const res = await post(body);
      expect([res.status, await code(res)], errorCode).toEqual([400, errorCode]);
    };
    await reject({ ...one, ends_on: '2025-06-22' }, 'LEAVE_RANGE_INVALID');
    await reject({ ...one, units: '0' }, 'LEAVE_UNITS_INVALID');
    await reject({ ...one, units: '25' }, 'LEAVE_UNITS_INVALID');
    expect(await count()).toBe(before);
    expect((await post({ ...one, ends_on: '2025-06-24', units: '48' })).status).toBe(201);
    expect(await count()).toBe(before + 1);
  });

  it('본인 목록 display_status: 철회 WITHDRAWN, 취소(cancelled_at) CANCELLED, 나머지는 status 그대로 — 옛 status·cancelled 칸도 남는다', async () => {
    const want: [string, boolean, string][] = [
      ['SUBMITTED', false, 'SUBMITTED'], ['APPROVED', false, 'APPROVED'], ['REJECTED', false, 'REJECTED'],
      ['CANCELLED', false, 'WITHDRAWN'], ['APPROVED', true, 'CANCELLED'], ['SUBMITTED', true, 'CANCELLED'],
    ];
    const ids: string[] = [];
    for (const [status, cancelled] of want) ids.push(await seedRequest(self, legacy, status, cancelled));
    const res = await listMine(hrRequest(env, 'hr/me/leave-requests', undefined, { token: env.deniedToken }));
    expect(res.status).toBe(200);
    const rows = (await res.json()).rows as { id: string; status: string; cancelled: boolean; display_status: string }[];
    want.forEach(([status, cancelled, display], i) => {
      expect(rows.find((r) => r.id === ids[i]), display).toMatchObject({ status, cancelled, display_status: display });
    });
  });

  it('신청 가능 정책 목록도 같은 규칙: asOf 하루 기준 기간·지점·유형, 방식 OFF 면 법정 빠짐', async () => {
    const future = await seedPolicy(`FUT2_${crypto.randomUUID()}`, { validFrom: '2025-07-01' });
    const other = await seedPolicy(`BR2B_${crypto.randomUUID()}`, { branchId: branch2 });
    const adminOnly = await seedPolicy('UNEXCUSED_ABSENCE');
    const ids = async (mode: 'HIRE_DATE' | 'OFF') => (await inRequest(env,
      (c) => readRequestablePolicies(c, env.seed.companyAId, self, '2025-06-20', mode))).map((p) => p.id);
    const on = await ids('HIRE_DATE');
    expect(on).toEqual(expect.arrayContaining([pol.annual, pol.monthly, legacy]));
    for (const id of [future, other, adminOnly]) expect(on).not.toContain(id);
    const off = await ids('OFF');
    expect(off).toContain(legacy);
    expect(off).not.toContain(pol.monthly);
    expect(off).not.toContain(pol.annual);
  });
});
```

### §2 기존 시험 두 개를 결정 D3(본인만 신청)에 맞춘다 — 이 둘만 고친다
이 두 파일은 "범용 생성 201·DRAFT 수정 200" 을 단언한다. D3 로 그 동작이 405 가 되므로 아래 그대로 바꾼다. 아래에 적지 않은 줄·단언은 그대로 둔다. 이 절의 줄 번호는 모두 고치기 전 원문 기준이다(줄 텍스트로 찾는다).

1. tests/pg/pgr3_7_hr_flow.test.ts
   - :1 위에 `import crypto from 'node:crypto';` 와 `import { Client } from 'pg';` 두 줄을 더하고, :2 `import { createTestToken } from './fixtures/pgr3_0_fixture';` 를 `import { adminConfig, createTestToken } from './fixtures/pgr3_0_fixture';` 로.
   - :19 `});`(body 함수 끝) 바로 아래에 다음 함수를 더한다:
```ts
  // 범용 생성은 D3(본인만 신청)로 막혀 DRAFT 를 SQL 로 넣는다(PGR165)
  const seedDraft = async () => {
    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();
    try {
      return (await c.query(`INSERT INTO app.leave_request (company_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
        VALUES ($1, $2, $3, $4, '2026-03-02', '2026-03-03', 2.5, 'DRAFT') RETURNING id`,
      [co, `LR-SEED-${crypto.randomUUID()}`, env.ids.employee, env.ids.policy])).rows[0].id as string;
    } finally { await c.end(); }
  };
```
   - 첫 it(:33-44): 제목을 `'범용 생성은 본문과 무관하게 405, 쓰기 0 (D3 본인만 신청)'` 으로, :41 `expect(res.status, k).toBe(400);` 를 `expect(res.status, k).toBe(405);` 로. 반복문 닫는 `}`(:42) 바로 아래에 두 줄:
     `const plain = await api.create('leave-requests', { token: tokenA, companyId: co, body: body() });`
     `expect([plain.status, plain.body.error.code]).toEqual([405, 'CREATE_NOT_ALLOWED']);`
   - 둘째 it(:46-79): 제목을 `'시드 DRAFT → 목록 → 단건 → 수정 405 → 불허 전이 400 → 전이 → 취소'` 로. :47-51 다섯 줄(created 생성·201·document_no·DRAFT 단언·`leaveId = created.body.id;`)을 `leaveId = await seedDraft();` 한 줄로. :61-63 patched 세 줄을 아래 두 줄로:
     `const patched = await api.patch('leave-requests', { token: tokenA, companyId: co, id: leaveId, body: { row_version: 1, units: '1' } });`
     `expect([patched.status, patched.body.error.code]).toEqual([405, 'METHOD_NOT_ALLOWED']);`
     :74 `expect(edit.status).toBe(409);` 를 `expect(edit.status).toBe(405);` 로만 바꾼다(:73 은 그대로). 목록(:53-55)·단건(:57-59, units '2.5000')·불허 전이 400 TRANSITION_NOT_ALLOWED·전이 200 SUBMITTED·취소 200 cancel_reason 은 그대로.
   - 셋째 it(:81-90): 제목을 `'다른 회사 토큰은 404, 읽기 전용 멤버 POST 도 405(쓰기 0)'` 로, :86 `expect(denied.status).toBe(403);` 를 `expect(denied.status).toBe(405);` 로.
2. tests/pg/w4_h_attendance_leave.test.ts
   - :45 it 제목을 `'should block generic leave create (405), submit a seeded draft, and log WBS timesheet via /api/v2/r/timesheets'` 로.
   - :56 `expect(leaveRes.status).toBe(201);` 를 `expect(leaveRes.status).toBe(405);` 로, :58 `const leaveData = await leaveRes.json();` 를 아래로 바꾼다:
```ts
    const leaveData = (await env.admin.query(
      `INSERT INTO app.leave_request (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
       VALUES ($1, $2, $3, $4, $5, '2026-11-10', '2026-11-12', 3, 'DRAFT') RETURNING id`,
      [env.seed.companyAId, env.seed.branchAId, `LR-SEED-${randomUUID()}`, employeeId, policyId])).rows[0] as { id: string };
```
     :59-66 전이 200 단언과 그 아래 contract·timesheet 단언은 그대로.

### §3 새 파일 src/lib/hr/leaveRequestRules.ts
아래 내용 그대로.

```ts
import { countDaysBetweenInclusive, type LeaveMode } from './leaveEntitlement';
import { isRequestableLeaveType, normalizeLeaveType } from './leaveTypes';

// PG 휴가 신청 규칙 하나(PGR165, 완성점검 H5). 본인 신청·범용 제출·신청 가능 목록이 같은 함수를 탄다.
// 옛 Firestore 경로의 countLeaveHours(leaveTypes.ts)는 이 규칙과 별개다(그 경로는 따로 정리한다).

export interface RequestablePolicy { code: string; accrual: string | null; valid_from: string; valid_to: string | null; branch_id: string | null }
export type PolicyBlock = 'INVALID' | 'NOT_REQUESTABLE' | null;

const STATUTORY_ACCRUALS = ['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY'];
const MAX_HOURS_PER_DAY = 24;
const STATUTORY_HOURS_PER_DAY = 8;

/** 정책을 range(목록은 from = to = asOf) 동안 이 지점·방식에서 신청할 수 있는가. INVALID 가 NOT_REQUESTABLE 보다 먼저 */
export function policyBlock(p: RequestablePolicy, range: { from: string; to: string }, mode: LeaveMode, branchId: string | null): PolicyBlock {
  if (p.valid_from > range.from || (p.valid_to !== null && p.valid_to < range.to)) return 'INVALID';
  if (p.branch_id !== null && p.branch_id !== branchId) return 'INVALID';
  if (mode === 'OFF' && p.accrual !== null && STATUTORY_ACCRUALS.includes(p.accrual)) return 'INVALID';
  if (normalizeLeaveType(p.code) !== null && !isRequestableLeaveType(p.code)) return 'NOT_REQUESTABLE';
  return null;
}

/** 법정 연차 시간: 하루는 1~8시간 정수, 여러 날은 8의 배수이고 8×달력일수 이하(SPEC §1) */
export function validStatutoryUnits(units: string | number, startsOn: string, endsOn: string): boolean {
  const hours = Number(units);
  if (!Number.isInteger(hours) || hours <= 0) return false;
  const days = countDaysBetweenInclusive(startsOn, endsOn);
  return days === 1 ? hours <= STATUTORY_HOURS_PER_DAY : hours % STATUTORY_HOURS_PER_DAY === 0 && hours <= STATUTORY_HOURS_PER_DAY * days;
}

/** 모든 정책의 기간·시간 모양(완성점검 M10). 종료가 시작 앞이면 기간 오류, 0 이하·숫자 아님·하루 24시간×달력일수 초과는 시간 오류 */
export function requestShapeError(startsOn: string, endsOn: string, units: string | number): 'LEAVE_RANGE_INVALID' | 'LEAVE_UNITS_INVALID' | null {
  if (endsOn < startsOn) return 'LEAVE_RANGE_INVALID';
  const hours = Number(units);
  if (!(hours > 0) || hours > MAX_HOURS_PER_DAY * countDaysBetweenInclusive(startsOn, endsOn)) return 'LEAVE_UNITS_INVALID';
  return null;
}
```
- `countDaysBetweenInclusive`·`LeaveMode` 는 src/lib/hr/leaveEntitlement.ts 에서 이미 export 된다(:1 LeaveMode). 이름이 다르면 tsc 가 알려 주는 export 이름으로 import 줄만 맞춘다.

### §4 src/server/hr/leave/requestRules.ts — 두 입구가 같은 함수를 탄다
1. :2 `import { countDaysBetweenInclusive } from '@/lib/hr/leaveEntitlement';` 를 `import { policyBlock, requestShapeError, type RequestablePolicy, validStatutoryUnits } from '@/lib/hr/leaveRequestRules';` 로 바꾼다.
2. :11 `import { readStatutoryPolicies } from './settings';` 를 `import { readLeaveSettings, readStatutoryPolicies } from './settings';` 로.
3. :35-41 validUnits 주석과 함수 7줄을 지우고 그 자리에 아래를 넣는다:
```ts
/** 기간·시간 모양(모든 정책). 본인 신청은 INSERT 전에, 범용 제출은 assertSubmittable 이 부른다 */
export function assertRequestShape(startsOn: string, endsOn: string, units: string | number): void {
  const err = requestShapeError(startsOn, endsOn, units);
  if (err === 'LEAVE_RANGE_INVALID') throw new HttpError(400, err, '종료일은 시작일과 같거나 뒤여야 합니다');
  if (err === 'LEAVE_UNITS_INVALID') throw new HttpError(400, err, '신청 시간은 0보다 크고 하루 24시간을 넘을 수 없습니다');
}

/** 정책 유효 기간·지점·방식·신청 가능 유형(완성점검 H1·H5). 본인 신청과 범용 제출이 같은 함수를 탄다 */
export async function assertPolicyRequestable(client: PoolClient, companyId: string,
  req: Pick<LeaveRow, 'leave_policy_id' | 'starts_on' | 'ends_on' | 'branch_id'>): Promise<void> {
  const policy = (await client.query<RequestablePolicy>(
    `SELECT code, accrual_rule->>'accrual' AS accrual, to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
       to_char(valid_to, 'YYYY-MM-DD') AS valid_to, branch_id
     FROM app.leave_policy WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`, [companyId, req.leave_policy_id])).rows[0];
  const { mode } = await readLeaveSettings(client, companyId);
  const block = policy ? policyBlock(policy, { from: req.starts_on, to: req.ends_on }, mode, req.branch_id) : 'INVALID';
  if (block === 'INVALID') throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
  if (block === 'NOT_REQUESTABLE') throw new HttpError(403, 'LEAVE_TYPE_NOT_REQUESTABLE', '관리자가 등록하는 휴가 유형입니다');
}
```
4. assertSubmittable(:61-71): 함수 첫 줄 `const bucket = await statutoryBucket(client, companyId, req.leave_policy_id);` 바로 위에 두 줄을 넣는다:
```ts
  assertRequestShape(req.starts_on, req.ends_on, req.units);
  await assertPolicyRequestable(client, companyId, req);
```
   그리고 `if (!validUnits(req.units, req.starts_on, req.ends_on)) {` 를 `if (!validStatutoryUnits(req.units, req.starts_on, req.ends_on)) {` 로(그 아래 400 LEAVE_UNITS_INVALID 문구는 그대로). 나머지 줄 순서(lockAttendance → 단위 → bucketFor → assertOpen → 잔여)는 그대로.
   assertSubmittable 위 주석(:60) `*/` 바로 앞에 ` 모양·정책 검사는 모든 정책, 그 뒤는 법정만` 을 덧붙인다.
5. applyApproval·afterLeaveTransition·reverseApprovedLeave·bucketFor·assertOpen 은 바꾸지 않는다.

### §5 src/app/api/v2/hr/me/leave-requests/route.ts — 본인 신청이 같은 함수를 탄다(H1·M10·M13)
1. :14-15 createSchema 두 줄을 한 줄로: `const createSchema = z.object({ leave_policy_id: uuid, starts_on: date, ends_on: date, units: f.num(10, 4) }).strict();`
   그 위 주석(:13) 끝에 ` 기간·시간 모양은 handler 의 assertRequestShape 가 코드와 문구로 400(PGR165 — zod 문구는 defineRoute 가 응답에 싣지 않는다)` 를 덧붙인다.
2. createMine(:19-44)의 첫 부분 :20-34(구조 분해 줄부터 documentNo 줄까지)를 아래로 바꾼다. :35 INSERT 부터 :44 `}` 까지(RETURNING·rows[0]·assertSubmittable·return row)는 글자 그대로 둔다.
```ts
  const { client, companyId, memberId, input } = ctx;
  assertRequestShape(input.starts_on, input.ends_on, input.units);
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  const branchId = (await client.query<{ branch_id: string | null }>(
    'SELECT branch_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, employeeId])).rows[0].branch_id;
  await assertPolicyRequestable(client, companyId,
    { leave_policy_id: input.leave_policy_id, starts_on: input.starts_on, ends_on: input.ends_on, branch_id: branchId });
  const documentNo = await nextDocumentNo(client, 'LR' as DocumentType, null, input.starts_on);
```
3. import: :7 `import { assertSubmittable } from '@/server/hr/leave/requestRules';` 를 `import { assertPolicyRequestable, assertRequestShape, assertSubmittable } from '@/server/hr/leave/requestRules';` 로. :2 `import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';` 와 :5 `import { HttpError } from '@/server/http/errors';` 는 tsc·lint 가 안 쓰임을 알려 주면 지운다.
4. listMine(:46-54)의 SELECT 칸 줄(:50) `       units::text AS units, status, cancelled_at IS NOT NULL AS cancelled` 를 아래 두 줄로(FROM 줄은 그대로):
```sql
       units::text AS units, status, cancelled_at IS NOT NULL AS cancelled,
       CASE WHEN cancelled_at IS NOT NULL THEN 'CANCELLED' WHEN status = 'CANCELLED' THEN 'WITHDRAWN' ELSE status END AS display_status
```
5. POST 의 beforeTx(PGR164 warmLeaveHolidays)·GET 은 그대로.

### §6 src/server/hr/leave/balance.ts — 신청 가능 목록도 같은 함수(H5)
1. :4 `import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';` 를 `import { policyBlock, type RequestablePolicy } from '@/lib/hr/leaveRequestRules';` 로 바꾼다(파일 안 다른 곳에서 normalizeLeaveType·isRequestableLeaveType 를 쓰면 그 import 는 남긴다 — tsc·lint 로 확인).
2. readRequestablePolicies(:168-188)에서 `): Promise<PolicyView[]> {` 줄 다음부터 함수 닫는 `}` 앞까지의 본문을 아래로 바꾼다(함수 이름·인자·반환 타입 그대로):
```ts
  const { rows } = await client.query<PolicyView & RequestablePolicy & { employee_branch_id: string | null }>(
    `SELECT p.id, p.code, p.name, p.accrual_rule->>'accrual' AS accrual, to_char(p.valid_from, 'YYYY-MM-DD') AS valid_from,
       to_char(p.valid_to, 'YYYY-MM-DD') AS valid_to, p.branch_id, e.branch_id AS employee_branch_id
     FROM app.leave_policy p JOIN app.employee e ON e.company_id = p.company_id AND e.id = $2
     WHERE p.company_id = $1 AND p.cancelled_at IS NULL
     ORDER BY p.code, p.id`,
    [companyId, employeeId],
  );
  return rows.filter((r) => policyBlock(r, { from: asOf, to: asOf }, mode, r.employee_branch_id) === null)
    .map(({ id, code, name, accrual }) => ({ id, code, name, accrual }));
```
3. 파일이 196줄을 넘지 않게 한다(지금 188줄).

### §7 범용 생성 막기·DRAFT 수정 없애기(H1, D3)
1. src/server/resources/types.ts — :29 `selfMemberColumn?: string; …` 줄 바로 아래에 한 줄:
   `createBlocked?: string; // 있으면 범용 생성(POST)을 인증 전에 405 CREATE_NOT_ALLOWED 와 이 문구로 막는다 — 전용 경로만(PGR165)`
2. src/app/api/v2/r/[resource]/route.ts — POST 의 readOnly 405 블록(:130-136) 닫는 `}` 바로 아래에:
```ts
  if (def.createBlocked) {
    return formatErrorResponse(405, 'CREATE_NOT_ALLOWED', def.createBlocked);
  }
```
   GET·defineRoute 이하 본문은 바꾸지 않는다.
3. src/server/resources/domains/hr_approval_hr2.ts — leaveRequestsResource 의 `updateSchema: leaveRequestCreate`(:24)부터 `.strict(),`(:27)까지 4줄을 지우고 그 자리에 한 줄:
   `createBlocked: '휴가는 직원 본인이 신청합니다. 이미 쓴 휴가는 조정으로 넣습니다', // D3·PGR165 — 본인 신청은 /api/v2/hr/me/leave-requests`
   `createSchema: leaveRequestCreate,`(:23)·leaveRequestCreate 정의(:8-17)·editableStatuses·transitions·cancellable·beforeTransitionTx·afterTransition·beforeCancel 은 그대로 둔다.

### §8 확인·보고·커밋
- verify(프론트매터)를 포그라운드로 한 번에 돌려 exit 0 을 확인한다.
- REPORT_PGR165-LVRULE.md 에: §1 실패 줄, 바꾼 파일별 줄 수 변화, verify 각 단계 결과(시험 파일 수·시험 수), `wc -l src/server/hr/leave/balance.ts src/server/hr/leave/requestRules.ts src/server/resources/domains/hr_approval_hr2.ts 'src/app/api/v2/r/[resource]/route.ts'` 결과, 그리고 아래 "남은 막음" 표를 그대로 옮긴다.

| 막힌 것 | 파일:줄 | 기다리는 것 |
|---|---|---|
| 관리자 휴가 대리 등록 폼이 범용 생성을 불러 405 를 받는다 | src/components/hr/HrLeaveFormModal.tsx:24 | H 화면 세션이 폼을 내리고 조정 화면으로 바꾼다(D3) |

- git add 로 owns 파일만 넣고 아래 메시지로 커밋한다.

## 허용
- §1 시험의 import 경로가 tsc 에서 틀리면 경로만 고친다(이름·단언은 그대로).
- §2 의 두 기존 시험 파일은 §2 에 적은 줄만 고친다.
- tsc·lint 가 요구하는 타입 표기(예: rows 의 제네릭, Pick 타입)만 더하는 것, 안 쓰이게 된 import 를 지우는 것.
- git commit -m "feat(hr): PGR165 휴가 신청 규칙 하나로 — 범용 생성 405·DRAFT 수정 제거(D3), 정책·모양 검사 lib 통합, 본인 목록 display_status"

## 보고
REPORT_PGR165-LVRULE.md(owns). 위 §8 항목만.

## 금지
- 화면 파일 변경 금지: src/components/hr/HrLeaveFormModal.tsx:24·src/components/hr/useLeaveDecision.ts:59 를 포함해 src/components/**, src/hooks/** 전부.
- 옛 Firestore 휴가 경로 변경 금지: src/lib/hr/leaveTypes.ts:132 countLeaveHours, src/services/leave/**, approvalCreation.ts, JoinDateField.tsx.
- applyApproval(src/server/hr/leave/requestRules.ts:74)·reverseApprovedLeave·bucketFor·잠금 순서 변경 금지. 법정 검사 순서(lockAttendance → 단위 → bucketFor → assertOpen → 잔여) 변경 금지.
- 범용 자원을 readOnly 로 막기 금지(전이·취소까지 막힌다). 범용 전이 DRAFT→SUBMITTED 를 지우는 것 금지.
- 본인 목록의 status·cancelled 칸 삭제·이름 변경 금지(display_status 는 더하기만).
- src/server/http/defineRoute.ts:61 변경 금지(zod 문구를 응답에 싣는 전역 변경 금지 — 문구 없는 refine 이 많아 'Invalid input' 이 새어 나간다).
- §2 에 적지 않은 기존 시험 수정 금지. 단언 삭제·완화(toBe→toBeDefined 등)·skip·timeout 변경 금지.
- owns 밖 파일 수정 금지. --no-verify 금지. BOM 금지. 503 으로 막는 새 분기 금지.
