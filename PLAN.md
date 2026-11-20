---
intent: "PGR159-LVG2: PG 연차(설계 pg-leave-accrual SPEC §9 조각 G 의 뒤 절반 G2, PGR158-LVG 다음) — 본인 휴가 신청 POST(바로 SUBMITTED, 직원·지점·작성자·번호는 서버 값, 관리자 전용 유형 403, 정책 기간 밖·취소 409 INVALID_LEAVE_POLICY, 법정 정책은 G1 assertSubmittable), 내 신청 최근 50건 GET, 내 SUBMITTED 철회 POST(buildTransition 재사용, 남의 것·없는 것 404·다른 상태 409 INVALID_STATE)"
risk: high
bundle: "PGR158-LVG 와 합치면 owns 가 8개를 넘어 오케스트레이터 지시로 나눴고, G1 의 requestRules·훅이 병합된 레인 위에서만 도는 순서 계약이라 묶지 못함"
owns:
  - src/app/api/v2/hr/me/leave-requests/route.ts
  - src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts
  - tests/pg/pg_leave_self_requests.test.ts
  - REPORT_PGR159-LVG2.md
owns_source: "클로드 확인(A:/lanes/pgr156-lvf ff7f6b60 + lane/pgr155-lve 536d4f9c, 11-21). 전제: PGR158-LVG(G1)가 병합된 레인에서 디스패치한다(src/server/hr/leave/requestRules.ts 의 assertSubmittable 과 범용 전이·취소 훅이 있어야 한다). 본인 경로 선례 src/app/api/v2/hr/me/attendance/route.ts 와 E 의 src/app/api/v2/hr/me/leave-balance/route.ts(action 없음 = 멤버십만, ctx.client 그대로). findSelfEmployeeId src/server/hr/w4/selfAttendance.ts:12-27(직원 행이 RLS 로 안 보이면 404 EMPLOYEE_NOT_FOUND). uuid·date·lockAttendance·hrRoute src/server/hr/w4/schema.ts:7-8·52-54·87. 동적 경로 모양 src/app/api/v2/engines/payroll/[id]/route.ts:18-23(scripts/harness/route-params-guard.mjs 가 export async function 과 await context.params 를 본다). 정책 유효 조건 src/server/engines/attendance/load.ts:79-85, 관리자 전용 유형 src/lib/hr/leaveTypes.ts:71-92(E 의 readRequestablePolicies src/server/hr/leave/balance.ts:150-170 과 같은 조건). nextDocumentNo src/server/db/documentNo.ts:3-24(DocumentType 에 LR 없음, 'WHT' as DocumentType 선례 src/app/api/v2/engines/withholding/filing/run/route.ts:136, 범용 생성은 taxUnit null 로 부른다 src/app/api/v2/r/[resource]/route.ts:158-163, 번호 함수 app.next_document_no 0005_hardening2_retention.sql:27-48 은 권한을 보지 않는다). 번호 모양 LR-연도-8자리 tests/pg/pgr3_7_hr_flow.test.ts:49. buildTransition src/server/resources/sql.ts:113-124, leaveRequestsResource src/server/resources/domains/hr_approval_hr2.ts:17-44, f.num src/server/resources/domains/hr_approval_fields.ts:25-26, leave_request 표 0001_init.sql:2024-2036(units numeric(10,4), status CHECK 에 CANCELLED 있음). 권한 없는 시드 회원은 branchA BRANCH 범위 placeholder 권한이 있어 branchA 행이 보인다(tests/pg/fixtures/seed.ts:86-95, 0031_branch_scope.sql:130-176). 새 hr 라우트는 src/server/modules/routeModuleMap.ts:31 hr 접두사로 H 모듈, src/lib/subscription/apiModuleGate.ts:10 v2 EXEMPT."
tests_checked:
  - "src/server/modules/routeModuleMap.test.ts·src/server/modules/routeModuleMap.registered.test.ts·src/lib/subscription/apiModuleGate.coverage.test.ts — 새 라우트 두 개의 모듈 확인(hr 접두사 H, v2 EXEMPT). verify 에 넣음, 고치지 않음"
  - "src/app/api/__tests__/no-toplevel-env-throw.test.ts·tests/pg/no-firebase.test.ts — 새 라우트 파일을 훑는다. verify 에 넣음, 고치지 않음"
  - "tests/pg/pgr55_self_attendance_noperm.test.ts — 본인 경로 회귀(selfAttendance.ts 를 바꾸지 않음). verify 에 넣음, 고치지 않음"
  - "tests/pg/pg_leave_request_rules.test.ts(G1)·tests/pg/pg_leave_balance.test.ts(E) — 이 계약은 assertSubmittable·readLeaveBalance 를 부르기만 한다. verify 에 넣음, 고치지 않음"
verify: npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts src/server/modules/routeModuleMap.registered.test.ts src/lib/subscription/apiModuleGate.coverage.test.ts src/app/api/__tests__/no-toplevel-env-throw.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveTypes.test.ts src/lib/hr/leaveTypes.attendance.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pgr55_self_attendance_noperm.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/no-firebase.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_accrual_cron.test.ts && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/route-params-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR159-LVG2 — 본인 휴가 신청·조회·철회

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §5(본인 신청·철회)·§7(본인 경로는 멤버십만)·§8 G·§9 G. 사장님 승인 11-20 21:50(SPEC §10-1 법정 최소 정확히).
순서: D(PGR154)·E(PGR155)·F(PGR156)를 합친 레인 → PGR158-LVG(G1) 병합 → 이 계약. G1 이 없으면 src/server/hr/leave/requestRules.ts 가 없어 assertSubmittable import 가 깨진다.
i18n: 화면 문구(t())를 만들지 않는다 — 해당 없음. 오류 메시지는 서버 응답 문자열이다.

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_self_requests.test.ts

아래를 그대로 만든다. §2 전에는 라우트 파일 두 개가 없어 import 에서 빨갛다. `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_self_requests.test.ts` 를 한 번 돌려 실패 줄(모듈을 찾을 수 없다는 줄)을 REPORT ①에 적는다. 시험 순서를 바꾸지 않는다(1번이 firstId 를 만들고, 3번이 내 신청 2건을 단언하고, 4번이 행을 더한다).

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as withdrawMine } from '../../src/app/api/v2/hr/me/leave-requests/[id]/cancel/route';
import { GET as listMine, POST as postMine } from '../../src/app/api/v2/hr/me/leave-requests/route';
import { readLeaveBalance } from '../../src/server/hr/leave/balance';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedLegacyPolicy, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR159 본인 휴가 신청·조회·철회', () => {
  let env: LeaveEnv;
  let pol: { annual: string; monthly: string };
  let polB: { annual: string; monthly: string };
  let legacy: string;
  let self: string;
  let other: string;
  let firstId: string;

  const code = async (res: Response) => { const b = await res.json(); return b.error?.code ?? b.code; };
  const post = (body: unknown, o: { token?: string; company?: string; key?: string } = {}) =>
    postMine(hrRequest(env, 'hr/me/leave-requests', body, { token: env.deniedToken, ...o }));
  const list = (query = '') => listMine(hrRequest(env, `hr/me/leave-requests${query}`, undefined, { token: env.deniedToken }));
  const withdraw = (id: string) => withdrawMine(
    hrRequest(env, `hr/me/leave-requests/${id}/cancel`, {}, { token: env.deniedToken }), { params: Promise.resolve({ id }) });
  const count = async (table: 'leave_request' | 'leave_ledger') =>
    (await env.admin.query(`SELECT count(*)::int AS n FROM app.${table}`)).rows[0].n as number;
  const seedPolicy = async (policyCode: string, o: { validTo?: string; cancelled?: boolean } = {}) => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to,
        cancelled_at, cancelled_by, cancel_reason) VALUES ($1, $2, NULL, $3, $3, '{}'::jsonb, '2020-01-01', $4, $5, $6, $7)`,
    [id, env.seed.companyAId, policyCode, o.validTo ?? null,
      ...(o.cancelled ? [new Date().toISOString(), env.seed.memberAId, '시험 취소'] : [null, null, null])]);
    return id;
  };
  const seedRequest = async (employeeId: string, status: string) => (await env.admin.query(`INSERT INTO app.leave_request
      (company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
      VALUES ($1, $2, $3, $4, $5, '2025-07-10', '2025-07-10', 1, $6) RETURNING id`,
  [env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, legacy, status])).rows[0].id as string;
  const stateOf = async (id: string) => (await env.admin.query(`SELECT status, cancelled_at IS NOT NULL AS cancelled
    FROM app.leave_request WHERE id = $1`, [id])).rows[0];

  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    pol = await seedStatutoryPolicies(env);
    polB = await seedStatutoryPolicies(env, env.seed.companyBId);
    legacy = await seedLegacyPolicy(env);
    self = await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberNoPermId });
    other = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedLeaveEmployee(env, { hiredOn: '2025-03-15', memberId: env.seed.memberBId, companyId: env.seed.companyBId });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  it('신청: 201·SUBMITTED, 직원·지점·작성자는 서버 값, 번호 LR-연도-8자리, 같은 키 재요청은 행 1개, 대기 8시간', async () => {
    const before = await count('leave_request');
    const key = crypto.randomUUID();
    const body = { leave_policy_id: pol.monthly, starts_on: '2025-06-20', ends_on: '2025-06-20', units: '8' };
    const res = await post(body, { key });
    expect(res.status).toBe(201);
    const row = await res.json();
    expect(row).toMatchObject({ employee_id: self, branch_id: env.seed.branchAId, leave_policy_id: pol.monthly,
      starts_on: '2025-06-20', ends_on: '2025-06-20', units: '8.0000', status: 'SUBMITTED' });
    expect(row.document_no).toMatch(/^LR-2025-\d{8}$/);
    firstId = row.id;
    expect((await post(body, { key })).status).toBe(201);
    expect(await count('leave_request')).toBe(before + 1);
    expect((await env.admin.query('SELECT created_by, branch_id FROM app.leave_request WHERE id = $1', [row.id])).rows[0])
      .toEqual({ created_by: env.seed.memberNoPermId, branch_id: env.seed.branchAId });
    const balance = await inRequest(env, (c) => readLeaveBalance(c, env.seed.companyAId, self, '2025-06-20', '2025-06-20'));
    expect(balance.monthly).toMatchObject({ pending_hours: 8, available_hours: 16 });
  });

  it('신청 거부는 행 0: 본문 employee_id·branch_id·종료가 시작 앞·0시간 400, 관리자 전용 403, 지난·취소 정책 409, 하루 9시간 400, 잔여 부족 409, 직원 행 없음 404, 방식 끔 회사(B) 법정 409', async () => {
    const before = await count('leave_request');
    const day = { leave_policy_id: pol.monthly, starts_on: '2025-06-23', ends_on: '2025-06-23', units: '8' };
    const expectReject = async (res: Response, status: number, errorCode?: string) => {
      expect(res.status).toBe(status);
      if (errorCode) expect(await code(res)).toBe(errorCode);
    };
    await expectReject(await post({ ...day, employee_id: other }), 400);
    await expectReject(await post({ ...day, branch_id: env.seed.branchAId }), 400);
    await expectReject(await post({ ...day, ends_on: '2025-06-22' }), 400);
    await expectReject(await post({ ...day, units: '0' }), 400);
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy('UNEXCUSED_ABSENCE') }), 403, 'LEAVE_TYPE_NOT_REQUESTABLE');
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy(`OLD_${crypto.randomUUID()}`, { validTo: '2025-01-31' }) }), 409, 'INVALID_LEAVE_POLICY');
    await expectReject(await post({ ...day, leave_policy_id: await seedPolicy(`GONE_${crypto.randomUUID()}`, { cancelled: true }) }), 409, 'INVALID_LEAVE_POLICY');
    await expectReject(await post({ ...day, units: '9' }), 400, 'LEAVE_UNITS_INVALID');
    await expectReject(await post({ ...day, ends_on: '2025-06-25', units: '24' }), 409, 'LEAVE_BALANCE_INSUFFICIENT');
    await expectReject(await post(day, { token: env.token }), 404, 'EMPLOYEE_NOT_FOUND');
    await expectReject(await post({ ...day, leave_policy_id: polB.monthly }, { token: env.tokenB, company: env.seed.companyBId }), 409, 'INVALID_LEAVE_POLICY');
    expect(await count('leave_request')).toBe(before);
    expect(await count('leave_ledger')).toBe(0);
  });

  it('조회: 내 신청만 최근 순, 모르는 쿼리 400', async () => {
    const res1 = await post({ leave_policy_id: legacy, starts_on: '2025-07-01', ends_on: '2025-07-01', units: '1.5' });
    expect(res1.status).toBe(201);
    const latest = (await res1.json()).id as string;
    await seedRequest(other, 'SUBMITTED');
    const res = await list();
    expect(res.status).toBe(200);
    const rows = (await res.json()).rows as { id: string; units: string; status: string; cancelled: boolean }[];
    expect(rows.map((r) => r.id)).toEqual([latest, firstId]);
    expect(rows[0]).toMatchObject({ units: '1.5000', status: 'SUBMITTED', cancelled: false });
    expect((await list('?foo=1')).status).toBe(400);
  });

  it('철회: 내 SUBMITTED 만 CANCELLED, 남의 것·없는 것·uuid 아님 404, 승인된 것 409 INVALID_STATE — 원장 0', async () => {
    const mine = await post({ leave_policy_id: legacy, starts_on: '2025-07-03', ends_on: '2025-07-03', units: '2' });
    const id = (await mine.json()).id as string;
    const res = await withdraw(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, status: 'CANCELLED' });
    expect(await stateOf(id)).toMatchObject({ status: 'CANCELLED', cancelled: false });
    const theirs = await seedRequest(other, 'SUBMITTED');
    expect((await withdraw(theirs)).status).toBe(404);
    expect((await withdraw(crypto.randomUUID())).status).toBe(404);
    expect((await withdraw('not-a-uuid')).status).toBe(404);
    expect(await stateOf(theirs)).toMatchObject({ status: 'SUBMITTED' });
    const approved = await seedRequest(self, 'APPROVED');
    const denied = await withdraw(approved);
    expect([denied.status, await code(denied)]).toEqual([409, 'INVALID_STATE']);
    expect(await stateOf(approved)).toMatchObject({ status: 'APPROVED' });
    expect(await count('leave_ledger')).toBe(0);
  });
});
```

입력 변형별 기대값(위 시험이 고정한다, 본인 = 권한 없는 시드 회원·branchA 직원·입사 2025-03-15, 2025-06-20 기준 월차 잔여 24시간):

| 경우 | 기대 |
|---|---|
| 본문에 employee_id·branch_id, 종료가 시작 앞, 0시간 | 400(행 0) |
| 관리자 전용 유형(UNEXCUSED_ABSENCE) | 403 LEAVE_TYPE_NOT_REQUESTABLE(행 0) |
| 정책 기간 밖(valid_to 2025-01-31)·취소된 정책 | 409 INVALID_LEAVE_POLICY(행 0) |
| 법정 하루 9시간 | 400 LEAVE_UNITS_INVALID(행 0, G1 assertSubmittable) |
| 법정 잔여 부족(대기 8 + 새 24 > 24) | 409 LEAVE_BALANCE_INSUFFICIENT(행 0) |
| 방식 끔 회사(B)의 법정 정책 | 409 INVALID_LEAVE_POLICY(행 0, G1 bucketFor) |
| 직원 행 없음(userA) | 404 EMPLOYEE_NOT_FOUND |
| 같은 Idempotency-Key 재요청 | 201·행 1개 |
| 철회: 남의 것·없는 것·uuid 아님 | 404 |
| 철회: SUBMITTED 아님(APPROVED) | 409 INVALID_STATE |

### §2 새 파일 두 개 — 그대로 만든다

src/app/api/v2/hr/me/leave-requests/route.ts

```ts
import { z } from 'zod';
import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';
import { type DocumentType, nextDocumentNo } from '@/server/db/documentNo';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { assertSubmittable } from '@/server/hr/leave/requestRules';
import { date, hrRoute, uuid } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { f } from '@/server/resources/domains/hr_approval_fields';

// 본인 휴가 신청(SPEC §5 본인 신청·§7). 직원·지점·작성자는 서버 값이고 본문으로 받지 않는다(strict)
const createSchema = z.object({ leave_policy_id: uuid, starts_on: date, ends_on: date, units: f.num(10, 4) }).strict()
  .refine((v) => v.ends_on >= v.starts_on && Number(v.units) > 0);
type CreateInput = z.infer<typeof createSchema>;
const SELF_LIST_LIMIT = 50;

async function createMine(ctx: RouteContext<CreateInput>) {
  const { client, companyId, memberId, input } = ctx;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  const branchId = (await client.query<{ branch_id: string | null }>(
    'SELECT branch_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, employeeId])).rows[0].branch_id;
  const policy = (await client.query<{ code: string; valid_from: string; valid_to: string | null; branch_id: string | null }>(
    `SELECT code, to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_to, 'YYYY-MM-DD') AS valid_to, branch_id
     FROM app.leave_policy WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`, [companyId, input.leave_policy_id])).rows[0];
  if (!policy || policy.valid_from > input.starts_on || (policy.valid_to !== null && policy.valid_to < input.ends_on) ||
      (policy.branch_id !== null && policy.branch_id !== branchId)) {
    throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
  }
  if (normalizeLeaveType(policy.code) !== null && !isRequestableLeaveType(policy.code)) {
    throw new HttpError(403, 'LEAVE_TYPE_NOT_REQUESTABLE', '관리자가 등록하는 휴가 유형입니다');
  }
  const documentNo = await nextDocumentNo(client, 'LR' as DocumentType, null, input.starts_on);
  const row = (await client.query(
    `INSERT INTO app.leave_request (company_id, branch_id, created_by, document_no, employee_id, leave_policy_id,
       starts_on, ends_on, units, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'SUBMITTED')
     RETURNING id, document_no, employee_id, branch_id, leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on,
       to_char(ends_on, 'YYYY-MM-DD') AS ends_on, units::text AS units, status`,
    [companyId, branchId, memberId, documentNo, employeeId, input.leave_policy_id, input.starts_on, input.ends_on, input.units])).rows[0];
  await assertSubmittable(client, companyId, row);
  return row;
}

async function listMine(ctx: RouteContext) {
  const employeeId = await findSelfEmployeeId(ctx.client, ctx.companyId, ctx.memberId);
  const r = await ctx.client.query(
    `SELECT id, document_no, leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on,
       units::text AS units, status, cancelled_at IS NOT NULL AS cancelled
     FROM app.leave_request WHERE company_id = $1 AND employee_id = $2 ORDER BY created_at DESC, id DESC LIMIT $3`,
    [ctx.companyId, employeeId, SELF_LIST_LIMIT]);
  return { rows: r.rows };
}

export const POST = hrRoute(defineRoute<CreateInput>({ method: 'POST', schema: createSchema, successStatus: 201, handler: createMine }));
export const GET = hrRoute(defineRoute({ method: 'GET', readOnly: true, schema: z.object({}).strict(), successStatus: 200, handler: listMine }));
```

src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts

```ts
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { hrRoute, lockAttendance, uuid } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { leaveRequestsResource } from '@/server/resources/domains/hr_approval_hr2';
import { buildTransition } from '@/server/resources/sql';

// 본인 철회(SPEC §5): 내 직원의 SUBMITTED 만 CANCELLED 로. 남의 것·없는 것 404, 다른 상태 409 INVALID_STATE
async function withdrawMine(ctx: RouteContext) {
  const { client, companyId, memberId } = ctx;
  const id = ctx.params.id;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  await lockAttendance(client, companyId);
  const found = (await client.query<{ status: string; cancelled: boolean }>(
    `SELECT status, cancelled_at IS NOT NULL AS cancelled FROM app.leave_request
     WHERE company_id = $1 AND id = $2 AND employee_id = $3 FOR UPDATE`, [companyId, id, employeeId])).rows[0];
  if (!found) throw new HttpError(404, 'NOT_FOUND', '휴가 신청을 찾을 수 없습니다');
  if (found.status !== 'SUBMITTED' || found.cancelled) {
    throw new HttpError(409, 'INVALID_STATE', '제출 상태의 신청만 철회할 수 있습니다');
  }
  const updated = await client.query<{ id: string; status: string }>(
    buildTransition(leaveRequestsResource).text, ['CANCELLED', memberId, id, 'SUBMITTED']);
  return { id: updated.rows[0].id, status: updated.rows[0].status };
}

const route = hrRoute(defineRoute({ method: 'POST', schema: z.object({}).strict(), successStatus: 200, handler: withdrawMine }));

export async function POST(req: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const params = await context.params;
  if (!uuid.safeParse(params.id).success) return formatErrorResponse(404, 'NOT_FOUND', '휴가 신청을 찾을 수 없습니다');
  return route(req, context);
}
```

- INSERT 뒤(0015_attendance.sql:20-46 트리거가 회사 잠금을 잡은 뒤) assertSubmittable 을 부른다. 이 신청은 이미 SUBMITTED 라 pending 에 들어 있고, 거부면 defineRoute 가 ROLLBACK 해(src/server/http/defineRoute.ts:187-192) 행이 0이다.
- 관리자 전용 판정은 E 의 readRequestablePolicies(src/server/hr/leave/balance.ts:150-170)와 같은 조건 `normalizeLeaveType(code) !== null && !isRequestableLeaveType(code)` 이다.
- 방식 끔 회사의 법정 정책은 G1 의 bucketFor(src/server/hr/leave/requestRules.ts)가 409 INVALID_LEAVE_POLICY 로 막는다. 이 계약에서 따로 검사하지 않는다.

### §3 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR159-LVG2.md 에 쓴다: ① §1 시험을 §2 전에 돌렸을 때의 실패 줄(라우트 모듈을 찾을 수 없음) ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 새 라우트 두 파일 줄 수(전부 200 이하) ④ 남은 막음: 새 막음 없음.
- 아래 커밋을 한 번 한다(owns 세 파일 + REPORT, PLAN.md 제외). 커밋 훅(lint-staged)이 끝날 때까지 기다린다:

git commit -m "feat(hr): PGR159 본인 휴가 신청·조회·철회 — 직원·지점·번호는 서버 값, 법정 규칙 검사, 관리자 전용 유형 403"

## 허용

- §1 시험·§2 라우트 두 개 새로 만들기, REPORT 쓰기, §3 의 커밋 한 번.

## 금지

- 본문으로 employee_id·branch_id·created_by·status·document_no 받기 금지(createSchema 는 strict 그대로). withCompanyWide 로 INSERT·조회 금지 — ctx.client(RLS) 그대로 쓴다.
- action·resourceType 붙이기 금지(본인 경로는 멤버십만, SPEC §7, src/app/api/v2/hr/me/attendance/route.ts 선례).
- assertSubmittable 을 INSERT 앞으로 옮기기 금지(pending 계산과 회사 잠금이 INSERT 뒤를 전제한다). 법정 규칙을 이 파일에 다시 쓰기 금지 — G1 의 src/server/hr/leave/requestRules.ts 를 부르기만 한다.
- 관리자 전용 판정 바꾸기 금지(src/lib/hr/leaveTypes.ts:71-92 와 E 의 readRequestablePolicies 조건 그대로).
- 철회를 cancelled_at(범용 취소 buildCancel)으로 하기 금지 — buildTransition(src/server/resources/sql.ts:113-124)을 재사용해 status 를 CANCELLED 로 바꾼다.
- 동적 경로를 export const 로 바꿔 route-params-guard(scripts/harness/route-params-guard.mjs)를 피하기 금지.
- DocumentType 에 'LR' 를 더하려고 src/server/db/documentNo.ts 를 고치는 것 금지 — `'LR' as DocumentType` 로 쓴다(src/app/api/v2/engines/withholding/filing/run/route.ts:136 선례).
- src/server/hr/leave/requestRules.ts·src/server/resources/domains/hr_approval_hr2.ts·src/server/resources/sql.ts·src/server/hr/w4/selfAttendance.ts·tests/pg/fixtures 의 모든 파일 수정 금지.
- 시험 단언을 바꾸거나 지우거나 it.skip 하는 것, 시험 순서 바꾸기 금지. 기능 삭제·503 대체 금지.
- `as any` 금지. `--no-verify` 금지. 새 코드에 t 라는 이름의 함수 호출 금지(scripts/check_i18n.js 동적 t() 검사). 새 코드에 `userId`·`companyCode`·`createdAt`·`updatedAt`·`isDeleted` 식별자 금지(eslint.config.mjs:41-63, scripts/harness/lint-flat.mjs:8 경고 상한).
- 운영 DB·push 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지. 파일은 편집 도구로 UTF-8·LF 로 만든다(셸 리다이렉트 금지).
