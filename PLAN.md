---
intent: "PGR171-LVSRV2: 연차 서버 정리 2 — 완성점검 M12(근태 엔진 잔여 라우트가 법정 연차를 원장 단순 합계로 따로 세던 것을 연차 잔여 readLeaveBalance 와 같은 숫자로, 연차 잔여 원장 조회가 취소된 원장 행을 빼지 않던 것도 함께), M14(본인 철회 라우트의 조립을 서버 모듈로 옮김, 동작 같음), 그리고 PGR169 검수 보정 1건(방식 행이 깨진 원장 있는 회사에서 방식을 되살리는 PUT 이 409 로 막히던 것)"
risk: high
owns:
  - src/server/hr/leave/ledgerBalances.ts
  - src/server/hr/leave/withdraw.ts
  - src/server/hr/leave/balance.ts
  - src/app/api/v2/engines/attendance/leave-balances/route.ts
  - src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts
  - tests/pg/pg_leave_balance.test.ts
  - src/server/hr/leave/saveSettings.ts
  - tests/pg/pg_leave_settings_repair.test.ts
  - REPORT_PGR171-LVSRV2.md
owns_source: "클로드 확인(레인 lane/pgr169-lvsrv, PGR169 정리 커밋 뒤, 11-21). M12: 옛 라우트 src/app/api/v2/engines/attendance/leave-balances/route.ts:10-30 은 leave_ledger 를 정책별로 단순 합산(:23 cancelled_at IS NULL). 호출부는 tests/pg/pgr5_attendance_flow.test.ts:5·:49-54 하나(비법정 정책, 기대 8.7500). 연차 잔여 src/server/hr/leave/balance.ts:40-47 readLeaveBalance, :13 BucketBalance.balance_hours(number), :71-75 원장 조회에 cancelled_at 조건이 없다. 법정 정책 id 는 src/server/hr/leave/settings.ts:58 readStatutoryPolicies(.monthly·.annual). 공휴일 주입은 requestRules.ts:57 과 같이 cachedLeaveHolidays(holidays.ts), 오늘은 @/server/time/kstDate todayKst, 공휴일 실패 503 문구는 requestRules.ts:58. M14: src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts:11-26 withdrawMine 이 findSelfEmployeeId→lockAttendance→SELECT FOR UPDATE→404→409→buildTransition 을 라우트 안에서 조립. 이 라우트를 import 하는 시험 tests/pg/pg_leave_self_requests.test.ts·tests/pg/pg_leave_cancel_lock_order.test.ts(원문 읽기 시험 없음 — readFileSync 0건). 시험 준비물 tests/pg/pg_leave_balance.test.ts:20-27 env·pol·seedAccrual(:32-38)·read(:30-31)·inRequest. 보정: PGR169 커밋 e752096c 뒤 src/server/hr/leave/saveSettings.ts:35 readLeaveSettingsForRepair 는 깨진 방식 행을 버리고 읽으므로, 그 앞에 성한 방식 행이 OFF 뿐이면 current.mode 가 OFF 다. :41-44 modeChanged 그리고 current.locked 이면 409 LEAVE_MODE_LOCKED 라서 원장 있는 회사(settings.ts:67-75 readLocked = 법정 정책 원장 행 존재)가 방식을 되살리는 PUT 이 막힌다(노트북 클로드 검수 [중]). 시험 tests/pg/pg_leave_settings_repair.test.ts:8-51(회사 A 를 순서대로 쓴다, :41-50 뒤 방식 OFF·근태 PUNCH 성한 행), 준비물 tests/pg/fixtures/pg_leave_accrual_fixture.ts:28 seedLeaveEmployee·:60 seedStatutoryPolicies·:70 seedSetting(effective_from 문자열)·:79 seedLedger. settings.ts readSettingRows 는 effective_from, id 순이고 현재 시각 거르기가 없다."
tests_checked:
  - "tests/pg/pgr5_attendance_flow.test.ts:49-54 — 비법정 정책 기대 balance_units 8.7500. 이 계약 뒤에도 그대로(비법정은 원장 합계 유지)"
  - "tests/pg/pg_leave_balance.test.ts:87-100 — 취소 원장 행 없음, 기대값 그대로"
  - "tests/pg/pg_leave_self_requests.test.ts·tests/pg/pg_leave_cancel_lock_order.test.ts — 철회 404·409·200 과 잠금 순서. 함수를 옮겨도 같은 순서라 그대로"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_balance.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_accrual_closing.test.ts tests/pg/pg_leave_settings_repair.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR171-LVSRV2 — 엔진 잔여를 연차 잔여와 같은 숫자로(M12)·철회 조립을 서버 모듈로(M14)

## 할 일

줄 번호는 고치기 전 원문 기준이다(줄 텍스트로 찾는다). 적지 않은 줄은 그대로 둔다.

### §0 PGR169 보정 — 깨진 방식 행 + 원장 있는 회사의 방식 복구 PUT (실패하는 시험 먼저)

1. `tests/pg/pg_leave_settings_repair.test.ts` 맨 위 fixture import 줄을 `import { createLeaveEnv, destroyLeaveEnv, seedLedger, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv } from './fixtures/pg_leave_accrual_fixture';` 로 바꾼다. 파일 마지막 `});`(describe 닫기) 바로 위, 셋째 `it(` 블록이 끝나는 `  });` 다음에 아래 블록을 그대로 넣는다.

```ts
  it('PGR171 원장이 있는 회사도 방식 행이 깨져 OFF 로 읽히면 방식을 되살리는 PUT 은 200, 되살린 뒤 다른 방식으로 바꾸면 409', async () => {
    const pol = await seedStatutoryPolicies(env);
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'ACCRUAL', units: '8', eventDate: '2025-04-15' });
    const now = (await env.admin.query<{ t: string }>('SELECT clock_timestamp()::text AS t')).rows[0].t;
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, now);
    expect((await get()).status).toBe(503);
    const res = await put({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect((await res.json()).mode).toBe('HIRE_DATE');
    const g = await get();
    expect([g.status, (await g.json()).mode]).toEqual([200, 'HIRE_DATE']);
    const again = await put({ mode: 'FISCAL_JAN1', attendance_basis: 'PUNCH' });
    expect([again.status, await code(again)]).toEqual([409, 'LEAVE_MODE_LOCKED']);
  });
```

고치기 전에는 첫 PUT 이 409 LEAVE_MODE_LOCKED 로 실패해야 한다.

2. `src/server/hr/leave/saveSettings.ts` — `if (modeChanged && current.locked) {` 한 줄을 아래 두 줄로 바꾼다(그 아래 throw·`}` 는 그대로).

```ts
  // 방식 행이 깨져 OFF 로 읽히면 원래 방식을 알 수 없다 — 이때만 잠금 검사를 건너뛰어 PUT 이 방식을 되살린다(PGR169 검수 보정)
  if (modeChanged && current.locked && !(modeBroken && current.mode === 'OFF')) {
```

`readLeaveSettingsForRepair`·settings.ts 는 바꾸지 않는다.

### §1 실패하는 시험 먼저

`tests/pg/pg_leave_balance.test.ts` 맨 위 import 에 `import { readLedgerBalances } from '../../src/server/hr/leave/ledgerBalances';` 한 줄을 `readLeaveBalance` import 줄(:5) 바로 아래에 더한다. 파일 끝 `});`(describe 닫기, 마지막 줄) 바로 위, 마지막 `it(` 블록이 끝나는 `  });` 다음에 아래 블록을 그대로 넣는다.

```ts
  it('PGR171 취소된 원장 행은 잔여에서 빠지고, 근태 엔진 잔여는 법정 정책에서 연차 잔여와 같은 숫자다', async () => {
    const e = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
    await seedAccrual(e, '2025-04-15', 8, null);
    await seedLedger(env, { employeeId: e, policyId: pol.monthly, eventType: 'USE', units: '-4', eventDate: '2025-05-01',
      branchId: null, sourceType: 'LEAVE_REQUEST' });
    await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, idempotency_key, reason, cancelled_at, cancelled_by, cancel_reason)
      VALUES ($1, NULL, $2, $3, '2025-05-02', -2, 'ADJUST', 'HR_ADJUST', $4, $5, '시험 조정', now(), $6, '시험 취소')`,
    [env.seed.companyAId, e, pol.monthly, crypto.randomUUID(), crypto.randomUUID(), env.seed.memberAId]);
    const b = await read(e, '2025-06-20');
    expect(b.monthly).toMatchObject({ allocated_hours: 24, adjusted_hours: 0, used_hours: 4, balance_hours: 20 });
    const rows = await inRequest(env, (c) => readLedgerBalances(c, env.seed.companyAId, null, { employee_id: e, as_of: '2025-06-20' }));
    expect(rows).toEqual([{ leave_policy_id: pol.monthly, balance_units: '20.0000' }]);
  });
```

고치기 전에는 `adjusted_hours: -2`·`balance_hours: 18` 로 실패하고, `ledgerBalances` 가 없어 import 에서 실패해야 한다.

### §2 M12 — `src/server/hr/leave/balance.ts`

:71-75 원장 조회의 `WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = ANY($3::uuid[])` 를 `WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = ANY($3::uuid[]) AND cancelled_at IS NULL` 로 바꾼다(같은 줄 안에서, 줄 수 그대로). 다른 줄은 건드리지 않는다.

### §3 M12 — 새 파일 `src/server/hr/leave/ledgerBalances.ts`

아래를 그대로 쓴다. SQL 은 옛 라우트 :12-26 을 글자 그대로 옮긴 것이다.

```ts
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { balanceSchema } from '@/server/engines/attendance/schema';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { readLeaveBalance } from './balance';
import { cachedLeaveHolidays } from './holidays';
import { readStatutoryPolicies } from './settings';

export interface LedgerBalanceRow { leave_policy_id: string; balance_units: string }

/** 근태 엔진 잔여(완성점검 M12): 법정 정책은 연차 잔여(readLeaveBalance)와 같은 숫자, 비법정 정책은 원장 합계 그대로 */
export async function readLedgerBalances(client: PoolClient, companyId: string, branchId: string | null,
  input: z.infer<typeof balanceSchema>): Promise<LedgerBalanceRow[]> {
  const rows = (await client.query<LedgerBalanceRow>(
    `SELECT l.leave_policy_id,
       to_char(coalesce(sum(l.units), 0), 'FM9999999990.0000') AS balance_units
     FROM app.leave_ledger l
     JOIN app.employee e
       ON e.company_id = l.company_id AND e.id = l.employee_id
       AND e.branch_id IS NOT DISTINCT FROM l.branch_id
     WHERE l.company_id = $1
       AND ($2::uuid IS NULL OR l.branch_id = $2)
       AND l.employee_id = $3
       AND ($4::uuid IS NULL OR l.leave_policy_id = $4)
       AND l.event_date <= $5::date
       AND l.cancelled_at IS NULL
       AND e.cancelled_at IS NULL
     GROUP BY l.leave_policy_id
     ORDER BY l.leave_policy_id`,
    [companyId, branchId, input.employee_id, input.leave_policy_id ?? null, input.as_of])).rows;
  const pol = await readStatutoryPolicies(client, companyId);
  if (!rows.some((r) => r.leave_policy_id === pol.monthly || r.leave_policy_id === pol.annual)) return rows;
  const b = await readLeaveBalance(client, companyId, input.employee_id, input.as_of, todayKst(), { holidays: cachedLeaveHolidays });
  if (b.holidays_unavailable) throw new HttpError(503, 'LEAVE_HOLIDAYS_UNAVAILABLE', '공휴일 정보를 잠시 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요');
  return rows.map((r) => {
    const bucket = r.leave_policy_id === pol.monthly ? b.monthly : r.leave_policy_id === pol.annual ? b.annual : null;
    return bucket ? { ...r, balance_units: bucket.balance_hours.toFixed(4) } : r;
  });
}
```

`readStatutoryPolicies` 의 반환 필드 이름이 `monthly`·`annual` 이 아니면(settings.ts:23 `StatutoryPolicies`) 그 이름으로 바꿔 쓰고 REPORT 에 적는다. `balanceSchema` 의 필드 이름이 `employee_id`·`leave_policy_id`·`as_of` 가 아니면 멈추고 REPORT 에 적는다.

### §4 M12 — `src/app/api/v2/engines/attendance/leave-balances/route.ts`

:10-30 handler 를 아래 한 줄로 바꾸고, 맨 위에 `import { readLedgerBalances } from '@/server/hr/leave/ledgerBalances';` 를 더한다. :1-9 은 그대로.

```ts
  handler: async ({ client, companyId, branchId, input }) => ({ rows: await readLedgerBalances(client, companyId, branchId ?? null, input) }),
```

### §5 M14 — 새 파일 `src/server/hr/leave/withdraw.ts` 와 철회 라우트

새 파일에 아래를 그대로 쓴다(본문은 cancel/route.ts:14-25 를 글자 그대로 옮긴 것).

```ts
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { lockAttendance } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { leaveRequestsResource } from '@/server/resources/domains/hr_approval_hr2';
import { buildTransition } from '@/server/resources/sql';

/** 본인 철회(SPEC §5): 내 직원의 SUBMITTED 만 CANCELLED 로. 남의 것·없는 것 404, 다른 상태 409 INVALID_STATE */
export async function withdrawMyLeaveRequest(client: PoolClient, companyId: string, memberId: string, id: string) {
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
```

`src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts`:
- :10-26(주석과 withdrawMine 전체)를 지운다.
- import 를 이렇게 바꾼다: :3 `import { formatErrorResponse } from '@/server/http/errors';`, :4 `import type { RouteContext } from '@/server/http/types';` 그대로, :5 `import { hrRoute, uuid } from '@/server/hr/w4/schema';`, :6·:7·:8 줄은 지우고 `import { withdrawMyLeaveRequest } from '@/server/hr/leave/withdraw';` 한 줄을 넣는다.
- :28 의 `handler: withdrawMine` 을 `handler: (ctx: RouteContext) => withdrawMyLeaveRequest(ctx.client, ctx.companyId, ctx.memberId, ctx.params.id)` 로 바꾼다. :30-34 POST 는 그대로.
- `ctx.memberId` 형이 string 이 아니어서 tsc 가 실패하면 withdraw.ts 의 `memberId` 형을 RouteContext['memberId'] 로 바꾼다(다른 해결 금지).

### §6 REPORT

`REPORT_PGR171-LVSRV2.md` 에 바꾼 파일·줄, verify 각 명령 결과(시험 수), §3·§5 의 이름 차이가 있었으면 그 내용, 아래 "남은 막음" 표를 적는다.

| 남은 것 | 파일:줄 | 기다리는 일 |
|---|---|---|
| 엔진 잔여는 원장 행이 있는 법정 정책만 돌려준다(행 없는 법정 정책은 예전처럼 없음) | src/server/hr/leave/ledgerBalances.ts | 엔진 소비 화면이 생길 때 |
| 방식 행이 깨져 OFF 로 읽히는 원장 있는 회사는 복구 PUT 한 번에 아무 방식이나 고를 수 있다(원래 방식 기록이 없음) | src/server/hr/leave/saveSettings.ts | 설정 복구 화면(H 화면 세션)이 원래 방식을 안내할 때 |

## 허용

- §3·§5 이름 차이 때문에 생기는 import 형 이름 조정(그 줄만).
- 커밋은 verify 가 모두 통과한 뒤 한 번:

git commit -m "fix(hr): PGR171 연차 서버 정리 2 — 엔진 잔여를 연차 잔여와 같은 숫자로·취소 원장 제외(M12)·본인 철회 조립을 서버 모듈로(M14)·깨진 방식 행 복구 PUT 잠금 보정"

## 금지

- §0·§1 밖의 시험 파일 수정, 기존 단언·기대값 변경, skip, timeout 변경.
- saveSettings.ts 의 §0 두 줄 외 변경(400 LEAVE_BASIS_REQUIRED·방식/근태 SET 조건은 그대로).
- balance.ts:71-75 원장 조회 조건 외 다른 줄 변경, readLeaveBalance 서명 변경.
- 옛 라우트의 응답 모양(`{ rows: [{ leave_policy_id, balance_units }] }`)·권한(route.ts:4-9) 변경, 비법정 정책 숫자 변경.
- 철회 순서(findSelfEmployeeId→lockAttendance→SELECT FOR UPDATE→404→409→전이) 변경, 404·409 코드·문구 변경.
- grants.ts·settings.ts·requestRules.ts·accrual.ts·snapshot.ts 수정, 새 마이그레이션, components·hooks·src/services/leave 수정.
- `--no-verify`, `--force`, push.
