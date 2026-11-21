---
intent: "PGR169-LVSRV1: 연차 서버 정리 1 — 완성점검 M3(근태·급여 마감 전에는 출근율 판정 부여를 FINAL 로 확정하지 않는다), M5(leave_accrual_route 읽기 정책 using(true) 를 자기 회사 + 요청 컨텍스트 없는 연결(크론)만으로 좁힌다, 마이그레이션 0076), M7(연차 설정 한 행이 깨져도 PUT 으로 새 행을 써서 고칠 수 있게 — 뒤에 같은 키의 성한 행이 있는 깨진 행은 건너뛴다)"
risk: high
owns:
  - db/migrations/0076_leave_accrual_route_scope.sql
  - src/server/hr/leave/accrual.ts
  - src/server/hr/leave/snapshot.ts
  - src/server/hr/leave/snapshot.test.ts
  - src/server/hr/leave/settings.ts
  - src/server/hr/leave/saveSettings.ts
  - tests/pg/pg_leave_accrual_closing.test.ts
  - tests/pg/pg_leave_settings_repair.test.ts
  - tests/pg/pg_leave_accrual_schema.test.ts
  - tests/pg/pg_leave_read.test.ts
  - REPORT_PGR169-LVSRV1.md
owns_source: "클로드 확인(레인 lane/pgr169-lvsrv, 기준 rebuild/pgr35-all 134dd3c1, 11-21). M3: accrual.ts:105 snapshotRow 로 행을 만들고 :107 INSERT_CHECK(새 행), :121-122 stored PROVISIONAL 이고 row FINAL 이면 FINALIZE(:50-52), :119-120 stored FINAL 이고 시간이 다르면 mismatched 만 센다. snapshot.ts:27 final = 판정 밖이거나 (today 가 부여일 뒤 그리고 보류 경고 없음) — 마감(module_closing_lock) 은 보지 않는다. 마감 표 0001_init.sql:1437-1445(module_type·lock_year_month date·is_locked·cancelled_at), 마감 조회 선례 0073_leave_accrual.sql:117-130 app.leave_period_closed(정의자, 컨텍스트 없으면 42501 LEAVE_CONTEXT_REQUIRED, ATTENDANCE·PAYROLL, 다른 지점 행 포함), :132-133 revoke·grant. writeCompanyAccruals 는 runLeaveAccrual :151 withRequest 안에서 돈다. M5: 0073:92-93 lar_select using (true), :94-99 insert·update 는 current_company_id. 읽는 곳 accrual.ts:142-143 getPool().query(요청 컨텍스트 없음), saveSettings.ts:22-23(회사 컨텍스트). app.current_company_id() 0001_init.sql:3402-3425 는 ctx_verified 가 아니면 null, begin_request 0001:3514-3517 set_config(..., true) 트랜잭션 범위. 시험 pg_leave_accrual_schema.test.ts:143-153 이 using(true) 를 단언(:151-152 B 회사 요청이 A 행을 읽음). M7: settings.ts:42 invalid() 503 LEAVE_SETTINGS_INVALID, :51-59 readSettingRows(effective_from, id 순), :78-99 readLeaveSettings(:88·:93 행 하나라도 safeParse 실패면 503). saveSettings.ts:35 PUT 이 먼저 readLeaveSettings 를 불러 깨진 행이면 PUT 도 503, :40 방식 SET, :41-44 근태 기준 SET. manage_company_setting CANCEL(0002_hardening.sql:165-205)은 cancelled_by·cancel_reason 을 채우지 않아 템플릿 제약(0001:136-137)에 걸리므로 쓰지 않는다. readLeaveSettings 호출부 accrual.ts:79, adjust.ts:33, balance.ts:50, requestRules.ts:49, saveSettings.ts:21·35, tests/pg/pg_leave_read.test.ts. 시험 준비물 tests/pg/fixtures/pg_leave_accrual_fixture.ts:17 inRequest·:28 seedLeaveEmployee·:60 seedStatutoryPolicies·:70 seedSetting, tests/pg/fixtures/w4_h_env.ts:12 hrRequest, 설정 PUT 시험 tests/pg/pg_leave_settings_adjust.test.ts:3·:37-38."
tests_checked:
  - "tests/pg/pg_leave_judgement_snapshot.test.ts:55-67 — 마감 행이 없는 회사의 부여일 다음 날 FINAL. 이 계약 뒤에도 그대로여야 한다(마감을 안 쓰는 회사는 바뀌지 않는다)"
  - "tests/pg/pg_leave_accrual_cron.test.ts — 마감 행 없음. runLeaveAccrual 이 getPool 로 route 를 읽어 companies 1 — 새 정책에서도 컨텍스트 없는 연결이라 그대로"
  - "tests/pg/pg_leave_read.test.ts:105-108 — 깨진 최신 행 503. 그대로 둔다"
  - "tests/pg/pg_leave_settings_adjust.test.ts:33 — env.admin(슈퍼유저)로 route 를 센다. 정책과 무관"
verify: npx vitest run src/server/hr/leave/snapshot.test.ts src/server/hr/leave/grants.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_closing.test.ts tests/pg/pg_leave_settings_repair.test.ts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_attendance_input.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR169-LVSRV1 — 마감 전 확정 보류(M3)·실행 주체 표 읽기 좁힘(M5)·깨진 설정 PUT 복구(M7)

## 할 일

이 절의 줄 번호는 모두 고치기 전 원문 기준이다(줄 텍스트로 찾는다). 아래에 적지 않은 줄은 그대로 둔다.

### §1 실패하는 시험 먼저

1. `src/server/hr/leave/snapshot.test.ts` — 파일 맨 위 `./snapshot` import 줄에 `holdUntilClosed`, `judgementMonths`, `type SnapshotRow` 를 더한다(이미 있는 이름은 그대로). 파일 맨 끝에 아래 블록을 그대로 붙인다(describe·it 이 vitest import 줄에 없으면 더한다).

```ts
describe('PGR169 마감 전에는 확정하지 않는다(완성점검 M3)', () => {
  const row = (o: Partial<SnapshotRow> = {}): SnapshotRow => ({ basis: 'MONTHLY_ACCRUAL', grant_date: '2025-04-15', expire_date: '2026-04-14',
    granted_hours: 8, status: 'FINAL', reason: null, period_start: '2025-03-15', scheduled_days: 21, excluded_days: 0, attended_days: 21,
    perfect_months: null, absent_dates: [], flags: [], effective_from: '2000-01-01', ...o });
  it('판정 기간 달은 시작 달부터 부여일 전날 달까지', () => {
    expect(judgementMonths('2025-03-15', '2025-04-15')).toEqual(['2025-03', '2025-04']);
    expect(judgementMonths('2024-12-01', '2025-01-01')).toEqual(['2024-12']);
    expect(judgementMonths('2024-03-15', '2025-03-15')).toHaveLength(13);
  });
  it('마감 월이 없는 회사는 그대로, 판정 기간 달이 다 마감됐으면 그대로, 하나라도 비면 PROVISIONAL', () => {
    expect(holdUntilClosed(row(), true, new Set())).toEqual(row());
    expect(holdUntilClosed(row(), true, new Set(['2025-03', '2025-04']))).toEqual(row());
    expect(holdUntilClosed(row(), true, new Set(['2025-03']))).toEqual(row({ status: 'PROVISIONAL' }));
    expect(holdUntilClosed(row(), true, new Set(['2025-04', '2025-05']))).toEqual(row({ status: 'PROVISIONAL' }));
  });
  it('판정 밖 부여·이미 PROVISIONAL·판정 기간 없음은 건드리지 않는다', () => {
    const open = new Set(['2025-01']);
    expect(holdUntilClosed(row(), false, open)).toEqual(row());
    expect(holdUntilClosed(row({ status: 'PROVISIONAL' }), true, open)).toEqual(row({ status: 'PROVISIONAL' }));
    expect(holdUntilClosed(row({ period_start: null }), true, open)).toEqual(row({ period_start: null }));
  });
});
```

2. 새 파일 `tests/pg/pg_leave_accrual_closing.test.ts` — 내용 그대로:

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeCompanyAccruals } from '../../src/server/hr/leave/accrual';
import { LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import {
  createLeaveEnv, destroyLeaveEnv, inRequest, seedLeaveEmployee, seedSetting, seedStatutoryPolicies, type LeaveEnv,
} from './fixtures/pg_leave_accrual_fixture';

const ON = '2000-01-01';
const okFetcher = vi.fn(async (y: number) => ({ success: true, holidays: [{ date: `${y}-01-01`, isHoliday: true }] }));

describe('PGR169 근태·급여 마감 전에는 판정 부여를 확정하지 않는다(완성점검 M3)', () => {
  let env: LeaveEnv;
  let emp: string;
  beforeAll(async () => {
    env = await createLeaveEnv();
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE' }, '2020-01-01T00:00:00Z');
    await seedStatutoryPolicies(env);
    emp = await seedLeaveEmployee(env, { hiredOn: '2025-03-15' });
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const runA = (today: string) => inRequest(env, (c) => writeCompanyAccruals(c, env.seed.companyAId, today, ON, okFetcher));
  const lock = (month: string, o: { locked?: boolean; type?: string } = {}) => env.admin.query(
    `INSERT INTO app.module_closing_lock (id, company_id, branch_id, module_type, lock_year_month, is_locked) VALUES ($1, $2, NULL, $3, $4, $5)`,
    [crypto.randomUUID(), env.seed.companyAId, o.type ?? 'ATTENDANCE', month, o.locked ?? true]);
  const check = async () => (await env.admin.query(`SELECT id, status, granted_hours FROM app.leave_entitlement_check
    WHERE employee_id = $1 AND grant_date = '2025-04-15'`, [emp])).rows[0];
  const accruals = async () => (await env.admin.query(`SELECT count(*)::int AS n FROM app.leave_ledger
    WHERE employee_id = $1 AND event_type = 'ACCRUAL'`, [emp])).rows[0].n as number;

  it('3월만 마감한 회사: 부여일 다음 날에도 2025-04-15 부여는 PROVISIONAL 8시간, ACCRUAL 1행', async () => {
    await lock('2025-03-01');
    await lock('2025-04-01', { locked: false });
    await runA('2025-04-16');
    expect(await check()).toMatchObject({ status: 'PROVISIONAL', granted_hours: 8 });
    expect(await accruals()).toBe(1);
  });

  it('4월을 급여 마감하면 다음 실행에 같은 행이 FINAL, 차이가 없어 ACCRUAL 은 그대로 1행', async () => {
    const before = await check();
    await lock('2025-04-01', { type: 'PAYROLL' });
    await runA('2025-04-17');
    expect(await check()).toMatchObject({ id: before.id, status: 'FINAL', granted_hours: 8 });
    expect(await accruals()).toBe(1);
  });
});
```

3. 새 파일 `tests/pg/pg_leave_settings_repair.test.ts` — 내용 그대로:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getSettings, PUT as putSettings } from '../../src/app/api/v2/hr/leave-accrual/settings/route';
import { ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY } from '../../src/server/hr/leave/settings';
import { initDefaultResources } from '../../src/server/resources';
import { createLeaveEnv, destroyLeaveEnv, seedSetting, type LeaveEnv } from './fixtures/pg_leave_accrual_fixture';
import { hrRequest } from './fixtures/w4_h_env';

describe('PGR169 깨진 연차 설정은 PUT 으로 고친다(완성점검 M7) — 시험 순서를 바꾸지 않는다', () => {
  let env: LeaveEnv;
  beforeAll(async () => {
    initDefaultResources();
    env = await createLeaveEnv();
  });
  afterAll(async () => { await destroyLeaveEnv(env); });

  const code = async (res: Response) => (await res.json()).error?.code;
  const put = (body: unknown) => putSettings(hrRequest(env, 'hr/leave-accrual/settings', body, { method: 'PUT' }));
  const get = () => getSettings(hrRequest(env, 'hr/leave-accrual/settings', undefined));
  const settingRows = async () => (await env.admin.query(`SELECT count(*)::int AS n FROM app.company_setting
    WHERE company_id = $1 AND setting_key IN ('hr.leave_accrual', 'hr.attendance_basis')`, [env.seed.companyAId])).rows[0].n as number;

  it('근태 기준 행이 깨지면 GET 503, 근태 기준 없이 PUT 하면 400 LEAVE_BASIS_REQUIRED 이고 설정 쓰기 0', async () => {
    await seedSetting(env, ATTENDANCE_BASIS_KEY, { basis: 'WEEKLY' }, '2020-01-01T00:00:00Z');
    const g = await get();
    expect([g.status, await code(g)]).toEqual([503, 'LEAVE_SETTINGS_INVALID']);
    const before = await settingRows();
    const res = await put({ mode: 'OFF' });
    expect([res.status, await code(res)]).toEqual([400, 'LEAVE_BASIS_REQUIRED']);
    expect(await settingRows()).toBe(before);
  });

  it('근태 기준을 함께 PUT 하면 200 이고 새 행이 깨진 행을 덮어 GET 이 다시 200', async () => {
    const res = await put({ mode: 'OFF', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect((await res.json()).attendance_basis).toBe('PUNCH');
    const g = await get();
    expect(g.status).toBe(200);
    expect((await g.json()).attendance_basis).toBe('PUNCH');
  });

  it('발생 방식 행이 깨지면 같은 방식으로 다시 PUT 해도 방식 행을 새로 써서 200(설정 +1행), GET 200·OFF', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'WEEKLY' }, '2021-01-01T00:00:00Z');
    expect((await get()).status).toBe(503);
    const before = await settingRows();
    const res = await put({ mode: 'OFF', attendance_basis: 'PUNCH' });
    expect(res.status).toBe(200);
    expect(await settingRows()).toBe(before + 1);
    const g = await get();
    expect([g.status, (await g.json()).mode]).toEqual([200, 'OFF']);
  });
});
```

4. `tests/pg/pg_leave_read.test.ts` — `it('settings: 값 모양이 틀리면 503 LEAVE_SETTINGS_INVALID'` 블록(:105-108) 닫는 `});` 바로 아래, describe 를 닫는 `});` 위에 아래 it 을 그대로 넣는다(앞 it 이 회사 B 에 깨진 방식 행을 넣은 뒤라 순서가 중요하다):

```ts
  it('settings: 깨진 행 뒤에 같은 키의 성한 행이 있으면 깨진 행을 건너뛴다(PGR169 M7)', async () => {
    await seedSetting(env, LEAVE_ACCRUAL_KEY, { mode: 'HIRE_DATE', started_on: '2024-01-01' }, '2021-01-01T00:00:00Z', { companyId: env.seed.companyBId });
    expect(await inRequest(env, (c) => readLeaveSettings(c, env.seed.companyBId), asB()))
      .toMatchObject({ mode: 'HIRE_DATE', started_on: '2024-01-01' });
  });
```

5. `tests/pg/pg_leave_accrual_schema.test.ts` — `it('실행 주체 표: ...'` 블록(:143-153)만 고친다.
   - 제목을 `'실행 주체 표: 자기 회사 upsert 는 되고 다른 회사 id INSERT 는 42501, 다른 회사 요청은 못 읽고 요청 컨텍스트 없는 연결(크론)만 모두 읽는다(PGR169 M5)'` 로.
   - :152 `expect(read.rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);` 를 `expect(read.rows).toEqual([]);` 로.
   - 그 줄 바로 아래(블록 닫는 `});` 위)에 세 줄을 넣는다:

```ts
    expect((await asA(c => c.query('SELECT company_id FROM app.leave_accrual_route'))).rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);
    const cron = await getPool().query('SELECT company_id FROM app.leave_accrual_route');
    expect(cron.rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);
```

   `getPool` 은 이 파일 :4 에서 이미 import 한다. 이 it 의 다른 줄은 그대로 둔다.

만든 뒤 §2~§5 전에 verify 의 첫 두 vitest 명령을 한 번 돌려 실패를 확인하고, 실패한 it 제목을 REPORT 에 적는다(새 함수가 없어 import 단계 실패·PROVISIONAL 기대 실패·400 기대 실패·[] 기대 실패가 정상).

### §2 새 파일 db/migrations/0076_leave_accrual_route_scope.sql — 내용 그대로

```sql
-- 0076_leave_accrual_route_scope.sql: PGR169 완성점검 M5·M3. 실행 주체 표 읽기를 자기 회사 + 요청 컨텍스트 없는 연결(크론)로 좁히고, 발생 크론이 마감 월을 읽는 정의자 함수를 더한다
-- 1. 0073:92-93 lar_select using (true) 교체. 요청 안(begin_request 가 app.company_id 를 세운 트랜잭션)에서는 자기 회사 행만, app.company_id 를 세우지 않은 연결(크론 runLeaveAccrual)만 모든 행을 본다. 위조된 컨텍스트(검증 안 됨)는 둘 다 아니라 0행
drop policy lar_select on app.leave_accrual_route;
create policy lar_select on app.leave_accrual_route for select to cobil_app
  using (company_id = app.current_company_id() or coalesce(current_setting('app.company_id', true), '') = '');

-- 2. 마감 월 목록(SPEC §9 확정 조건, 완성점검 M3): 0073 leave_period_closed 와 같은 조회·같은 컨텍스트 검사. 다른 지점 마감 행도 보이게 정의자
create function app.leave_closed_months() returns setof text
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare cid uuid := app.current_company_id();
begin
  if cid is null or app.current_request_id() is null then
    raise exception using errcode = '42501', message = 'LEAVE_CONTEXT_REQUIRED';
  end if;
  return query select distinct to_char(date_trunc('month', m.lock_year_month), 'YYYY-MM') from app.module_closing_lock m
    where m.company_id = cid and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null;
end; $$;

revoke all on function app.leave_closed_months() from public;
grant execute on function app.leave_closed_months() to cobil_app;
```

0073·0074 는 고치지 않는다(이미 적용된 마이그레이션).

### §3 M3 — src/server/hr/leave/snapshot.ts 와 accrual.ts

1. `snapshot.ts` 파일 맨 끝(`snapshotValues` 함수를 닫는 `}` 아래)에 그대로 붙인다:

```ts
/** 판정 기간의 달(YYYY-MM) — 시작 달부터 부여일 전날의 달까지 */
export function judgementMonths(periodStart: string, grantDate: string): string[] {
  const end = new Date(`${grantDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  const last = end.toISOString().slice(0, 7);
  const out: string[] = [];
  let [y, m] = periodStart.slice(0, 7).split('-').map(Number);
  for (let ym = periodStart.slice(0, 7); ym <= last; ym = `${y}-${String(m).padStart(2, '0')}`) {
    out.push(ym);
    m += 1;
    if (m === 13) { m = 1; y += 1; }
  }
  return out;
}

/** 근태·급여 마감을 쓰는 회사(마감 월이 하나라도 있음)는 판정 기간의 모든 달이 마감된 뒤에만 FINAL 이다(완성점검 M3).
 * 마감을 안 쓰는 회사·판정 밖 부여는 그대로 — 마감 뒤 출퇴근 정정이 FINAL 을 어긋나게 하지 않도록 */
export function holdUntilClosed(row: SnapshotRow, judged: boolean, closedMonths: ReadonlySet<string>): SnapshotRow {
  if (!judged || row.status !== 'FINAL' || row.period_start === null || closedMonths.size === 0) return row;
  return judgementMonths(row.period_start, row.grant_date).every((ym) => closedMonths.has(ym)) ? row : { ...row, status: 'PROVISIONAL' };
}
```

   `snapshotRow`·`snapshotValues`·`HOLD` 는 바꾸지 않는다.

2. `accrual.ts`
   - :14 import 줄 `import { type PendingLeave, snapshotRow, snapshotValues } from './snapshot';` 를 `import { holdUntilClosed, type PendingLeave, snapshotRow, snapshotValues } from './snapshot';` 로.
   - `const PENDING = ...` 문장(:54-56) 바로 아래에 두 줄:

```ts
/** 근태·급여 마감 월(0076 app.leave_closed_months, 다른 지점 행 포함) */
const CLOSED_MONTHS = 'SELECT app.leave_closed_months() AS ym';
```

   - :89 `await withCompanyWide(client, async () => {` 바로 아래 줄에 한 줄:

```ts
    const closedMonths = new Set((await client.query<{ ym: string }>(CLOSED_MONTHS)).rows.map((r) => r.ym));
```

   - :105 `const row = snapshotRow(j, today, eff, att?.flags ?? [], pending);` 를 아래로:

```ts
        const row = holdUntilClosed(snapshotRow(j, today, eff, att?.flags ?? [], pending), j.judged, closedMonths);
```

   그 밖의 accrual.ts 줄(INSERT_CHECK·FINALIZE·mismatched 분기·runLeaveAccrual)은 그대로 둔다. :142-143 의 route 읽기 SQL 도 그대로 둔다(§2 정책이 컨텍스트 없는 연결에는 모든 행을 보여 준다).

### §4 M7 — src/server/hr/leave/settings.ts 와 saveSettings.ts

1. `settings.ts` — `export async function readLeaveSettings(...)` 함수 전체(:78-99)를 아래 세 함수로 바꾼다. 다른 함수(readSettingRows·readStatutoryPolicies·readLocked·judgementStart·invalid)는 그대로 둔다.

```ts
/** 깨진 행은 뒤에 같은 키의 성한 행이 있으면 건너뛴다(완성점검 M7 — PUT 이 새 행으로 덮어 고친다). 뒤에 성한 행이 없는 키는 brokenKeys */
async function readSettingsCore(client: PoolClient, companyId: string, repair: boolean): Promise<{ settings: LeaveSettings; brokenKeys: string[] }> {
  const rows = await readSettingRows(client, companyId);
  const ok = rows.map((row) => (row.setting_key === LEAVE_ACCRUAL_KEY ? modeValue : basisValue).safeParse(row.value).success);
  const brokenKeys = [...new Set(rows.filter((row, i) => !ok[i]
    && !rows.some((later, j) => j > i && ok[j] && later.setting_key === row.setting_key)).map((row) => row.setting_key))];
  if (brokenKeys.length > 0 && !repair) throw invalid();
  let mode: LeaveMode = 'OFF';
  let startedOn: string | null = null;
  const history: BasisHistoryEntry[] = [];
  for (const [i, row] of rows.entries()) {
    if (!ok[i]) continue;
    if (row.setting_key === LEAVE_ACCRUAL_KEY) {
      const v = modeValue.parse(row.value);
      mode = v.mode;
      if (startedOn === null && v.started_on !== undefined) startedOn = v.started_on;
    } else {
      history.push({ basis: basisValue.parse(row.value).basis, from: row.from_kst, at: row.at_utc });
    }
  }
  const policies = await readStatutoryPolicies(client, companyId);
  const attendanceBasis: AttendanceBasis = history.length > 0 ? history[history.length - 1].basis : 'EXCEPTION';
  return {
    settings: { mode, attendance_basis: attendanceBasis, basis_history: history, policies, started_on: startedOn, locked: await readLocked(client, companyId, policies) },
    brokenKeys,
  };
}

export async function readLeaveSettings(client: PoolClient, companyId: string): Promise<LeaveSettings> {
  return (await readSettingsCore(client, companyId, false)).settings;
}

/** 설정 PUT 만 쓴다: 뒤에 성한 행이 없는 깨진 키를 버리고 읽어, PUT 이 그 키를 새 행으로 덮을 수 있게 한다 */
export function readLeaveSettingsForRepair(client: PoolClient, companyId: string): Promise<{ settings: LeaveSettings; brokenKeys: string[] }> {
  return readSettingsCore(client, companyId, true);
}
```

   한 줄이 lint 최대 길이를 넘으면 그 줄만 줄바꿈한다(내용은 그대로).

2. `saveSettings.ts`
   - :6-9 import 의 `readLeaveSettings,` 를 `readLeaveSettings, readLeaveSettingsForRepair,` 로(readLeaveSettings 는 :21 이 계속 쓴다).
   - :35 `const current = await readLeaveSettings(client, companyId);` 를 아래 여섯 줄로:

```ts
  const { settings: current, brokenKeys } = await readLeaveSettingsForRepair(client, companyId);
  const modeBroken = brokenKeys.includes(LEAVE_ACCRUAL_KEY);
  const basisBroken = brokenKeys.includes(ATTENDANCE_BASIS_KEY);
  if (basisBroken && input.attendance_basis === undefined) {
    throw new HttpError(400, 'LEAVE_BASIS_REQUIRED', '근태 기준 설정이 깨져 있어 근태 기준을 함께 저장해야 합니다');
  }
```

   - :40 `if (modeChanged) await setSetting(` 의 조건만 `if (modeChanged || modeBroken) await setSetting(` 로(뒤 인자는 그대로).
   - :42 `&& (current.basis_history.length === 0 || input.attendance_basis !== current.attendance_basis)) {` 를 `&& (basisBroken || current.basis_history.length === 0 || input.attendance_basis !== current.attendance_basis)) {` 로.
   - :36-39 잠금 409 검사, :45-57 정책·route, :58 마지막 readLeaveSettingsView(엄격 읽기)는 그대로 둔다. 마지막 엄격 읽기는 새 행이 깨진 행을 덮었으므로 통과한다.

### §5 확인·보고·커밋
1. verify 전체를 포그라운드로 돌려 exit 0 을 확인한다.
2. `wc -l` 로 바뀐 파일이 모두 200줄 미만인지 확인한다.
3. REPORT_PGR169-LVSRV1.md 에 §1 실패 줄, verify 결과(시험 수), 바뀐 파일 wc -l, 아래 "남은 막음" 표를 적는다.

| 남은 막음 | 파일:줄 | 기다리는 것 |
|---|---|---|
| 설정 화면이 GET 503 이면 PUT 폼을 못 연다 | 연차 설정 화면(H 화면 세션 몫) | 화면이 503 LEAVE_SETTINGS_INVALID 때 복구 폼(방식·근태 기준)을 보여 준다 |
| select using (true) 선례 두 곳 | db/migrations/0048_payment_portone.sql:19, db/migrations/0054_autopay.sql:73-74 | 같은 방식으로 좁히는 별도 계약 |

4. 커밋한다(아래 허용의 커밋 줄 그대로).

## 허용
- owns 의 파일 생성·수정
- git add 는 owns 파일만
- git commit -m "fix(hr): PGR169 연차 서버 정리 1 — 마감 전 판정 부여 확정 보류(M3)·실행 주체 표 읽기 좁힘 0076(M5)·깨진 설정 PUT 복구(M7)"

## 보고
REPORT_PGR169-LVSRV1.md(§5 의 내용). 계약과 다르게 한 것이 있으면 파일:줄과 이유를 따로 적는다.

## 금지
- 0073·0074 등 기존 마이그레이션 수정, 0075·0077 파일 생성(다른 세션 번호)
- accrual.ts:142-143 route 읽기 SQL 변경, accrual.ts:117-129 FINALIZE·INSERT_CHECK·mismatched 분기 변경
- snapshot.ts:18-45 snapshotRow·:15 HOLD 변경, flags 에 새 값 추가(0074 CHECK 와 어긋난다)
- manage_company_setting CANCEL 사용(템플릿 제약 위반), company_setting 행 UPDATE·DELETE
- settings.ts 엄격 읽기 완화 — 뒤에 성한 행이 없는 깨진 키는 계속 503(pg_leave_read.test.ts:105-108)
- §1 에 적지 않은 시험 수정, 단언 삭제·완화, skip, 시간 제한 변경
- src/components/**, src/hooks/**, src/services/leave/** 수정, 0048·0054 수정
- --no-verify, --force, git push
