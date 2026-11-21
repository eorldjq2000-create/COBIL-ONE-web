---
intent: "PGR164-LVHOL: 연차 신청·승인·크론이 근태 잠금(lockAttendance)을 잡은 트랜잭션 안에서 공휴일 외부 API(data.go.kr)를 부르지 않게 한다. 잠금 밖(beforeTx·크론 루프 전)에서 캐시를 데우고, 잠금 안에서는 캐시만 읽는다. 캐시에 없으면 '잔여 부족' 오판 대신 503 LEAVE_HOLIDAYS_UNAVAILABLE 로 막는다(완성점검 H2). 묶음: 크론 실패 로그에 company_id·요약 줄·1000건 경고(M8), 제약 위반 409 문구에서 재고 아닌 경우 '재고' 단어 제거(M6)"
risk: medium
bundle: "M6 defineRoute 문구와 M8 크론 로그는 1~2줄짜리라 같은 레인(같은 accrual.ts)에 묶는다"
owns:
  - src/lib/holidays/koreanHolidays.ts
  - src/server/hr/leave/holidays.ts
  - src/server/hr/leave/balance.ts
  - src/server/hr/leave/requestRules.ts
  - src/server/hr/leave/accrual.ts
  - src/app/api/v2/hr/me/leave-requests/route.ts
  - src/app/api/v2/r/[resource]/[id]/transition/route.ts
  - src/server/resources/types.ts
  - src/server/resources/domains/hr_approval_hr2.ts
  - src/server/http/defineRoute.ts
  - tests/pg/pg_leave_holiday_lock.test.ts
  - REPORT_PGR164-LVHOL.md
owns_source: "클로드 확인(레인 기준 lane/pgr163-lvs1 1bb91302, 11-21). koreanHolidays.ts: :24 holidayCache Map, :21 CACHE_TTL_MS, :29-31 clearHolidayCache, :37-39 getHolidayCacheSize, :45 fetchKoreanHolidays(캐시 확인 :58-64, 키 없으면 :67-75 503 반환, 그 뒤 네트워크). attendanceInput.ts: :9 HolidayResult, :11 HolidayFetcher, :36-38 attendanceRange(asOf) = {from: asOf-26개월, to: asOf}, :128 readEmployeeAttendance(... holidays = fetchKoreanHolidays), :142-145 결과 중 하나라도 실패면 holidays null → :82 flags 에 HOLIDAYS_UNAVAILABLE. balance.ts: :21-25 LeaveBalance, :29 JudgeOptions{effectiveFrom, holidays}, :40-47 readLeaveBalance, :55-64 head, :66-68 OFF 조기 반환, :91-96 판정 시 readEmployeeAttendance(opts.holidays) 후 att.flags 를 버림, :150-161 최종 반환. requestRules.ts: :7 todayKst import, :8 balance import, :9 employees import, :43-50 bucketFor 가 readLeaveBalance(..., req.starts_on, todayKst()) 를 opts 없이 부름(→ 기본 fetchKoreanHolidays 가 잠금 안에서 네트워크), :58-68 assertSubmittable(:62 lockAttendance 뒤 :66 bucketFor), :71-82 applyApproval(:75 lockAttendance 뒤 :79 bucketFor). accrual.ts: :2 fetchKoreanHolidays import, :11 grants import, :58-66 memoHolidays, :69-76 writeCompanyAccruals(:76 lockAttendance, :84 fetchYear = memoHolidays(holidays), :98 readEmployeeAttendance(fetchYear)), :135-161 runLeaveAccrual(:141 LIMIT 1000, :148 writeCompanyAccruals 호출, :157 console.error 에 code 만). defineRoute.ts(197줄): :115-140 beforeTx 는 authorize 확인 뒤 트랜잭션 밖에서 돈다, :165 beforeTx 가 있으면 withHookSession, :172-174 23505·23514·재고 정규식을 모두 '재고 부족 또는 비즈니스 제약조건 위반입니다' 로. http/types.ts:5-14 BeforeTxContext(input·params·companyId·authUser·branchId), :30 RouteDefinition.beforeTx. transition/route.ts: :31 id 를 params 에서 꺼냄, :65-72 defineRoute({ method, action, resourceType, requireMfa, schema: TransitionSchema, successStatus, handler }), :103-104 afterTransition. resources/types.ts:30-31 afterTransition·beforeCancel. hr_approval_hr2.ts(190줄):4 requestRules import, :45-46 afterTransition·beforeCancel. me/leave-requests/route.ts:7 requestRules import, :54 POST = hrRoute(defineRoute 제네릭 CreateInput, { method: 'POST', schema, successStatus: 201, handler: createMine })). withReadRequest(src/server/db/withReadRequest.ts:5)는 { user_id, companyId, branchId } 로 읽기 트랜잭션. 시험 준비물 tests/pg/fixtures/pg_leave_accrual_fixture.ts: createLeaveEnv·destroyLeaveEnv·inRequest(:17)·seedLeaveEmployee(:28)·seedStatutoryPolicies(:60, {annual, monthly} 반환)·seedSetting(:70). 판정 픽스처 모양은 tests/pg/pg_leave_judgement_snapshot.test.ts:11-37(ON='2000-01-01', HIRED='2025-03-15', GRANT='2025-04-15', 직원이 근태 행 없이 만근으로 월차 8 판정)."
tests_checked:
  - "tests/pg/pg_leave_judgement_snapshot.test.ts:59 — writeCompanyAccruals 를 직접 부르고 fetcher 호출 해를 [2023,2024,2025] 로 단언한다. writeCompanyAccruals 와 memoHolidays 는 바꾸지 않으므로 그대로 통과해야 한다"
  - "tests/pg/pg_leave_accrual_cron.test.ts:40·:132·:136 — runLeaveAccrual 요약 객체를 toEqual/toMatchObject 로 본다. 요약 칸은 바꾸지 않는다(로그 줄만 더함)"
  - "tests/pg/pg_leave_request_rules.test.ts:192 — 409 code 'CONFLICT' 를 단언한다. code 는 바꾸지 않고 문구만 바꾼다. 시험 어디에도 '재고 부족 또는' 문구 단언은 없다(grep 0건)"
  - "tests/pg/pg_leave_balance.test.ts — 잔여 응답을 칸 단위로 본다(전체 toEqual 없음). 새 칸 holidays_unavailable 을 더해도 그대로"
  - "tests/pg/pg_leave_self_requests.test.ts — 본인 POST 에 beforeTx 가 붙는다. 시험 환경에 공휴일 키가 없어 데우기는 바로 503 결과를 받고 넘어간다(판정 대상 부여가 없는 준비물이라 응답 그대로)"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/pg_leave_read.test.ts && npx vitest run src/lib/holidays/koreanHolidays.test.ts src/lib/hr/leaveAttendanceGrants.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR164-LVHOL — 공휴일 조회를 근태 잠금 밖으로

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_holiday_lock.test.ts
아래 내용 그대로 만든다(이름·단언 그대로). 만든 뒤 §2~§8 전에 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄을 적는다(새 export 가 없어 import 단계에서 실패하는 것이 정상).

```ts
import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearHolidayCache, primeHolidayCache } from '../../src/lib/holidays/koreanHolidays';
import { runLeaveAccrual } from '../../src/server/hr/leave/accrual';
import { judgementYears, warmLeaveHolidays } from '../../src/server/hr/leave/holidays';
import { afterLeaveTransition } from '../../src/server/hr/leave/requestRules';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const HIRED = '2025-03-15';
const STARTS = '2025-04-20';

describe('PGR164 공휴일 조회는 근태 잠금 밖에서만', () => {
  let env: LeaveEnv;
  let monthly: string;
  const oldKey = process.env.DATA_GO_KR_HOLIDAY_KEY;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: '2000-01-01' }, '2020-01-01T00:00:00Z');
    monthly = (await seedStatutoryPolicies(env)).monthly;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearHolidayCache();
    if (oldKey === undefined) delete process.env.DATA_GO_KR_HOLIDAY_KEY; else process.env.DATA_GO_KR_HOLIDAY_KEY = oldKey;
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const submitted = async () => {
    const employeeId = await seedLeaveEmployee(env, { hiredOn: HIRED });
    const id = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.leave_request (id, company_id, branch_id, document_no, employee_id, leave_policy_id, starts_on, ends_on, units, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 8, 'SUBMITTED')`,
      [id, env.seed.companyAId, env.seed.branchAId, `LR-${crypto.randomUUID()}`, employeeId, monthly, STARTS]);
    return id;
  };

  it('판정 해는 asOf 26개월 전 해부터 asOf 해까지', () => {
    expect(judgementYears(STARTS)).toEqual([2023, 2024, 2025]);
    expect(judgementYears('2026-01-05')).toEqual([2023, 2024, 2025, 2026]);
  });

  it('캐시가 비면 제출 판정은 네트워크를 부르지 않고 503 LEAVE_HOLIDAYS_UNAVAILABLE', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED')))
      .rejects.toMatchObject({ status: 503, code: 'LEAVE_HOLIDAYS_UNAVAILABLE' });
    expect(net).not.toHaveBeenCalled();
  });

  it('잠금 밖에서 데운 캐시로 판정하면 제출이 통과하고 잠금 안 네트워크는 0번', async () => {
    process.env.DATA_GO_KR_HOLIDAY_KEY = 'test-key';
    for (const y of judgementYears(STARTS)) primeHolidayCache(y, [{ date: `${y}-01-01`, name: '신정', isHoliday: true }]);
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const id = await submitted();
    await expect(inRequest(env, (c) => afterLeaveTransition(c, env.seed.companyAId, id, 'SUBMITTED'))).resolves.toBeUndefined();
    expect(net).not.toHaveBeenCalled();
  });

  it('데우기는 판정 해마다 한 번씩 묻고 실패해도 던지지 않는다', async () => {
    const fake = vi.fn(async (y: number) => {
      if (y === 2024) throw new Error('down');
      return { success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] };
    });
    await expect(warmLeaveHolidays(STARTS, fake)).resolves.toBeUndefined();
    expect(fake.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });

  it('크론은 회사 루프 전에 판정 해마다 한 번만 묻는다(회사 수와 무관)', async () => {
    const fake = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));
    await runLeaveAccrual('2025-04-16', '2000-01-01', fake);
    expect(fake.mock.calls.map((c) => c[0])).toEqual([2023, 2024, 2025]);
  });
});
```

### §2 src/lib/holidays/koreanHolidays.ts — 캐시 전용 읽기·시험용 채우기
`export function getHolidayCacheSize(): number {` 함수(:37-39)의 닫는 `}` 바로 뒤, fetchKoreanHolidays 위 주석(`한국 공휴일 조회 함수`) 앞에 아래 두 함수를 넣는다. fetchKoreanHolidays 본문은 바꾸지 않는다.

```ts
/** 캐시만 본다(네트워크 없음). 근태 잠금 안에서는 이것만 쓴다(PGR164) */
export async function cachedKoreanHolidays(year: string | number): Promise<FetchKoreanHolidaysResult> {
  const cached = holidayCache.get(String(year));
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) return { success: true, holidays: [...cached.holidays] };
  return { success: false, holidays: [], error: '공휴일 정보가 아직 준비되지 않았습니다.', statusCode: 503 };
}

/** 시험용: 해 하나를 캐시에 직접 넣는다 */
export function primeHolidayCache(year: string | number, holidays: KoreanHoliday[]): void {
  holidayCache.set(String(year), { timestamp: Date.now(), holidays: [...holidays] });
}
```

### §3 새 파일 src/server/hr/leave/holidays.ts
아래 내용 그대로.

```ts
import { cachedKoreanHolidays, fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { withReadRequest } from '@/server/db/withReadRequest';
import type { BeforeTxContext } from '@/server/http/types';
import { attendanceRange, type HolidayFetcher, type HolidayResult } from './attendanceInput';

// 공휴일 외부 조회는 근태 잠금 밖에서만 한다(PGR164). 잠금 안은 cachedLeaveHolidays 만 쓴다.

/** 잔여·판정이 asOf 에서 공휴일을 물을 수 있는 해(attendanceInput.ts attendanceRange 와 같은 범위) */
export function judgementYears(asOf: string): number[] {
  const from = Number(attendanceRange(asOf).from.slice(0, 4));
  const to = Number(asOf.slice(0, 4));
  const years: number[] = [];
  for (let y = from; y <= to; y += 1) years.push(y);
  return years;
}

/** 캐시만 읽는 fetcher — 없으면 실패 결과라 판정 flags 에 HOLIDAYS_UNAVAILABLE 이 선다 */
export const cachedLeaveHolidays: HolidayFetcher = (year) => cachedKoreanHolidays(year);

/** 잠금 밖에서 판정 해의 공휴일을 미리 묻는다. 실패는 삼키고(판정이 503 으로 막는다) 던지지 않는다 */
export async function warmLeaveHolidays(asOf: string, fetcher: HolidayFetcher = fetchKoreanHolidays): Promise<void> {
  await Promise.all(judgementYears(asOf).map((y) => fetcher(y).catch(() => undefined)));
}

/** 크론용: 해마다 한 번 물은 결과를 메모리에 들고 잠금 안에서는 그것만 돌려준다 */
export async function prefetchLeaveHolidays(asOf: string, fetcher: HolidayFetcher): Promise<HolidayFetcher> {
  const got = new Map<number, HolidayResult>();
  for (const y of judgementYears(asOf)) {
    got.set(y, await fetcher(y).catch((): HolidayResult => ({ success: false, holidays: [] })));
  }
  return async (y) => got.get(y) ?? { success: false, holidays: [] };
}

/** 범용 전이 beforeTx: 신청의 starts_on 을 읽기 트랜잭션으로 읽어 데운다. 안 보이면 그냥 둔다(본 트랜잭션이 404) */
export async function warmForLeaveRequest(c: BeforeTxContext, id: string): Promise<void> {
  const to = (c.input as { to?: string } | null)?.to;
  if (to !== 'SUBMITTED' && to !== 'APPROVED') return;
  const startsOn = await withReadRequest({ user_id: c.authUser.id, companyId: c.companyId, branchId: c.branchId ?? null },
    async (client) => (await client.query<{ s: string }>(
      `SELECT to_char(starts_on, 'YYYY-MM-DD') AS s FROM app.leave_request WHERE company_id = $1 AND id = $2`,
      [c.companyId, id])).rows[0]?.s);
  if (startsOn) await warmLeaveHolidays(startsOn);
}
```
- attendanceInput.ts 의 `HolidayResult` 는 이미 export 돼 있다(:9). attendanceInput.ts 는 고치지 않는다.
- withReadRequest 첫 인자 타입(RequestContext, src/server/db/types.ts)이 null 을 거부하면 `branchId: c.branchId ?? undefined` 로만 바꾼다.

### §4 src/server/hr/leave/balance.ts — 판정 flags 를 잔여에 실어 보낸다
1. `LeaveBalance` 인터페이스(:21-25)의 `contract_expired: boolean; mismatch: boolean;` 를 `contract_expired: boolean; mismatch: boolean; holidays_unavailable: boolean;` 로.
2. :66-68 OFF 조기 반환 `return { ...head, mismatch: false, monthly: null, annual: null, grants: [] };` 를 `return { ...head, mismatch: false, holidays_unavailable: false, monthly: null, annual: null, grants: [] };` 로.
3. :93 `let computed = sources;` 바로 아래에 `let holidaysUnavailable = false;` 한 줄.
4. :95 `const att = await readEmployeeAttendance(...)` 바로 아래에 `holidaysUnavailable = att.flags.includes('HOLIDAYS_UNAVAILABLE');` 한 줄.
5. 최종 반환(:154-160)의 `mismatch: grants.some((g) => g.mismatch),` 바로 아래에 `holidays_unavailable: holidaysUnavailable,` 한 줄.
그 밖의 산식·쿼리는 바꾸지 않는다.

### §5 src/server/hr/leave/requestRules.ts — 잠금 안은 캐시만, 없으면 503
1. `import { readLeaveEmployees } from './employees';`(:9) 바로 아래에 `import { cachedLeaveHolidays } from './holidays';`.
2. bucketFor(:43-50)의 첫 줄 `const balance = (await readLeaveBalance(client, companyId, req.employee_id, req.starts_on, todayKst()))[bucket];` 를 아래 세 줄로:
```ts
  const all = await readLeaveBalance(client, companyId, req.employee_id, req.starts_on, todayKst(), { holidays: cachedLeaveHolidays });
  if (all.holidays_unavailable) throw new HttpError(503, 'LEAVE_HOLIDAYS_UNAVAILABLE', '공휴일 정보를 잠시 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요');
  const balance = all[bucket];
```
나머지 bucketFor 줄은 그대로. assertSubmittable·applyApproval 은 bucketFor 를 거치므로 따로 고치지 않는다.

### §6 잠금 밖 데우기 연결
1. src/app/api/v2/hr/me/leave-requests/route.ts
   - `import { assertSubmittable } from '@/server/hr/leave/requestRules';`(:7) 바로 아래에 `import { warmLeaveHolidays } from '@/server/hr/leave/holidays';`.
   - :54 POST 의 defineRoute 객체에서 `successStatus: 201,` 바로 뒤에 `beforeTx: async (c) => { await warmLeaveHolidays(c.input.starts_on); },` 를 넣는다(줄이 길면 객체를 여러 줄로 펴도 된다). createMine 은 바꾸지 않는다.
2. src/server/resources/types.ts — :30 afterTransition 줄 바로 위에 한 줄:
   `beforeTransitionTx?: (ctx: BeforeTxContext, id: string) => Promise<void>; // 범용 전이 트랜잭션 전, 잠금 밖(외부 조회 데우기, PGR164)`
   BeforeTxContext 는 `@/server/http/types` 에서 type import 한다(RouteContext 를 가져오는 import 줄이 있으면 그 줄에 더한다).
3. src/app/api/v2/r/[resource]/[id]/transition/route.ts — :65-72 defineRoute 객체의 `successStatus: 200,` 바로 뒤에
   `beforeTx: def.beforeTransitionTx ? (c) => def.beforeTransitionTx!(c, id) : undefined,`
   한 줄. id 는 :31 에서 꺼낸 값이다. handler 는 바꾸지 않는다.
4. src/server/resources/domains/hr_approval_hr2.ts — :4 import 아래에 `import { warmForLeaveRequest } from '@/server/hr/leave/holidays';`, leaveRequestsResource 의 `afterTransition:`(:45) 줄 바로 위에 `beforeTransitionTx: (c, id) => warmForLeaveRequest(c, id),` 한 줄.

### §7 src/server/hr/leave/accrual.ts — 크론은 루프 전에 한 번 묻는다·로그 보강(M8)
1. `import { employeeGrants, employeeJudgements } from './grants';`(:11) 바로 아래에 `import { prefetchLeaveHolidays } from './holidays';`.
2. runLeaveAccrual(:135-161):
   - :140-141 `const { rows } = await getPool().query...LIMIT 1000');` 문장 바로 아래에 두 줄:
     `if (rows.length === 1000) console.warn('[leave-accrual] route limit reached', { limit: 1000 });`
     `const fetchYear = await prefetchLeaveHolidays(today, holidays);`
   - :148 `writeCompanyAccruals(client, route.company_id, today, effectiveFrom, holidays)` 의 마지막 인자 `holidays` 를 `fetchYear` 로.
   - :157 `console.error('[leave-accrual] company failed', { code: (err as { code?: string } | null)?.code });` 를 `console.error('[leave-accrual] company failed', { company_id: route.company_id, code: (err as { code?: string } | null)?.code });` 로.
   - for 루프가 끝난 뒤 `return summary;` 바로 위에 `if (summary.errors > 0) console.error('[leave-accrual] summary', { companies: summary.companies, errors: summary.errors });` 한 줄.
   writeCompanyAccruals·memoHolidays·AccrualSummary 칸은 바꾸지 않는다.

### §8 src/server/http/defineRoute.ts — 제약 위반 문구(M6)
:172-174 세 줄 블록을 아래 네 줄로 바꾼다(조건·status·code 그대로, 문구만 갈림). 파일이 200줄을 넘지 않게 정확히 이 4줄로 쓴다.
```ts
      if (e.code === '23505' || e.code === '23514' || /negative|가용량|재고/i.test(e.message)) {
        const stock = /negative|가용량|재고/i.test(e.message ?? '');
        return formatErrorResponse(409, 'CONFLICT', stock ? '재고 부족 또는 비즈니스 제약조건 위반입니다' : '이미 처리되었거나 저장 규칙에 맞지 않는 요청입니다');
      }
```

### §9 확인·보고·커밋
- verify(프론트매터)를 포그라운드로 한 번에 돌려 exit 0 을 확인한다.
- REPORT_PGR164-LVHOL.md 에: §1 실패 줄, 바꾼 파일별 줄 수 변화, verify 각 단계 결과(시험 파일 수·시험 수), `wc -l src/server/http/defineRoute.ts src/server/hr/leave/balance.ts src/server/resources/domains/hr_approval_hr2.ts` 결과.
- git add 로 owns 파일만 넣고 아래 메시지로 커밋한다.

## 허용
- §1 시험의 import 경로가 tsc 에서 틀리면 경로만 고친다(이름·단언은 그대로).
- §3 의 branchId 타입 맞춤(위에 적은 두 형태 중 하나).
- tsc·lint 가 요구하는 타입 표기(예: `(c: BeforeTxContext<CreateInput>)`)만 더하는 것.
- git commit -m "feat(hr): PGR164 공휴일 조회를 근태 잠금 밖으로(beforeTx·크론 선조회), 캐시 없으면 503 LEAVE_HOLIDAYS_UNAVAILABLE, 크론 로그·제약 위반 문구 보강"

## 보고
REPORT_PGR164-LVHOL.md(owns). 위 §9 항목만.

## 금지
- fetchKoreanHolidays 본문·캐시 TTL·MAX_CACHE_SIZE 변경 금지. 캐시를 끄거나 실패 결과를 캐시하는 변경 금지.
- writeCompanyAccruals(src/server/hr/leave/accrual.ts:70)·memoHolidays(src/server/hr/leave/accrual.ts:58)·attendanceInput.ts·leaveAttendanceRate.ts 변경 금지.
- 503 대신 잔여를 그대로 통과시키거나(판정 건너뛰기) HOLIDAYS_UNAVAILABLE 을 무시하는 변경 금지.
- 기존 시험 파일 수정 금지(새 파일 tests/pg/pg_leave_holiday_lock.test.ts 만). 단언 삭제·완화·skip·timeout 변경 금지.
- defineRoute 의 status·code('CONFLICT') 변경 금지, 다른 catch 분기 변경 금지.
- 크론 요약(AccrualSummary) 칸 추가·삭제 금지, 크론 라우트(src/app/api/v2/cron/leave-accrual/route.ts) 변경 금지.
- console 로그에 err.message·스택·비밀값을 넣지 않는다(company_id·code·개수만).
- owns 밖 파일 수정 금지. --no-verify 금지. BOM 금지.
