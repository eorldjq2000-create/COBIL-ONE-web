---
intent: "PGR151-LVA: PG 연차 발생 기능(설계 pg-leave-accrual SPEC §9 조각 A)의 스키마 0073 을 만든다 — 부여 기록 표·실행 주체 표, leave_ledger.reason 과 ADJUST 사유 CHECK, 법정 정책 하나·모양 고정·변경 금지, 역분개 한 번, 역분개 뒤 게시 휴가 수정 허용, 마감 확인 함수. 파일만 만들고 운영 DB 에는 적용하지 않는다"
risk: high
bundle: "SPEC §9 조각 A — 마이그레이션과 그 스키마 시험은 한 묶음이고, B·C 와 파일이 겹치지 않게 나눠 병렬로 돈다. 더 묶을 계약이 없다"
owns:
  - db/migrations/0073_leave_accrual.sql
  - tests/pg/pg_leave_accrual_schema.test.ts
  - REPORT_PGR151-LVA.md
owns_source: "클로드 확인(A:/lanes/pgr35-all 6f197668, 11-20). 마지막 마이그레이션 0072_access_log_client_event.sql. 공통 열 표 app._record_template(0001_init.sql:124-138)은 0001_init.sql:4272 에서 drop 되므로 새 표는 0018_budget.sql:11-57 처럼 열을 풀어 쓴다. 회사·지점 RLS 조건 원문 0001_init.sql:3888-3892(company_branch_scope). 새 표 권한·감사 모양 0062_token_purchase.sql:37-57(owner cobil_owner, FORCE RLS, revoke 뒤 grant select,insert,update, touch_audit·audit_mutation). enforce_scope 트리거 0018_budget.sql:56-57, 함수 본문 0001_init.sql:3668-3687(to_jsonb 로 branch_id·tax_unit_id 를 읽어 없는 열에도 안전). 실행 주체 표 정책 0054_autopay.sql:58-82(select using true, insert·update 는 current_company_id 일치). 모든 표에 uq_scope (company_id,id) 유일 색인이 있다(0001_init.sql:3868) — 복합 FK 대상으로 쓴다. 외래키 선두 열은 색인으로 덮여야 한다(tests/pg/fk_index.test.ts:38-60, 부분 색인도 indkey 로 센다). SECURITY DEFINER 함수는 PUBLIC 실행 차단·search_path 고정이어야 한다(tests/pg/sec_hardening.test.ts:50-78), 모든 app 표 RLS(:80-88). guard_posted_attendance_leave 원문 0015_attendance.sql:93-106, 권한 줄 :108-113, 마감 조회 원문 :62-66, leave_request_single_use 색인 :15-16. leave_ledger 정의 0001_init.sql:2038-2051(event_type 에 CHECK 없음, append_only_leave 트리거 :4269 는 UPDATE·DELETE 만 막음). leave_policy 정의 0001_init.sql:2013-2022(accrual_rule jsonb not null, unique(company_id,code,valid_from)). module_closing_lock 0001_init.sql 정의(unique(company_id,module_type,lock_year_month), branch_id 있음) + 0015_attendance.sql:8-10(ATTENDANCE 추가). begin_request 는 COMPANY 범위 권한자가 지점 없이 부르면 회사 전체(0031_branch_scope.sql:94-206). 시험 준비 tests/pg/fixtures/pgr5_attendance_fixture.ts:17(createAttendanceEnv, cobil_app 풀을 setPool), :67(seedScenario — '{}' 정책·APPROVED 휴가·ACCRUAL 1행). 시험 시드 tests/pg/fixtures/seed.ts:4-23(companyA·B, branchA, taxUnitA, userA·B 는 COMPANY '*' 권한, memberA). withRequest src/server/db/withRequest.ts:5-30. 코드에서 leave_ledger 에 ADJUST 를 쓰는 곳 0건(grep 'ADJUST' src·tests·db) [추정: 운영 PG 행은 조회 안 함 — 운영 적용 전 확인]."
tests_checked:
  - "tests/pg/pgr5_attendance_flow.test.ts·pgr5_attendance_isolation.test.ts — 근태 run 의 USE 쓰기·게시 휴가 가드(0015) 회귀. 고치지 않고 통과해야 한다(verify 에 넣음)"
  - "tests/pg/w4_h_attendance_leave.test.ts·pgr3_7_hr_flow.test.ts — leave_policy '{}' INSERT·leave_request 흐름 회귀(verify 에 넣음)"
  - "tests/pg/pgr3_7_registry.test.ts — information_schema 열 대조(ⓑⓔ). leave_ledger.reason 은 null 허용이라 필수 키가 늘지 않는다(verify 에 넣음)"
  - "tests/pg/sec_hardening.test.ts·fk_index.test.ts·migrate.test.ts — 새 표 RLS·정의자 함수 PUBLIC 차단·FK 색인·마이그레이션 재실행(verify 에 넣음)"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pgr5_attendance_isolation.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/sec_hardening.test.ts tests/pg/fk_index.test.ts tests/pg/migrate.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR151-LVA — 연차 발생 스키마 0073

설계: A:/lanes/_drafts/design/pg-leave-accrual/SPEC.md §1(법정 정책)·§2(부여 기록·실행 주체)·§5(취소·마감)·§7(조정 사유)·§8 A. 사장님 승인 11-20 21:50(SPEC §10-1).

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pg_leave_accrual_schema.test.ts

아래를 그대로 만든다. 0073 이 없으면 전부 빨갛다(표·열·함수 없음). 만든 뒤 한 번 돌려 실패를 확인하고 REPORT 에 실패 줄 수를 적는다.

```ts
import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPool } from '../../src/server/db/pool';
import { withRequest } from '../../src/server/db/withRequest';
import {
  createAttendanceEnv, destroyAttendanceEnv, seedScenario, type AttendanceEnv, type Scenario,
} from './fixtures/pgr5_attendance_fixture';

const rule = (accrual: string) => JSON.stringify({ v: 1, unit: 'HOUR', accrual });

describe('PGR151 연차 발생 스키마 0073', () => {
  let env: AttendanceEnv;
  let branch2: string;
  beforeAll(async () => {
    env = await createAttendanceEnv();
    branch2 = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, 'BR_A2', '2지점')`,
      [branch2, env.seed.companyAId, env.seed.taxUnitAId]);
  });
  afterAll(async () => { await destroyAttendanceEnv(env); });

  const asA = <T>(fn: (c: PoolClient) => Promise<T>, branchId: string | null = null) =>
    withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId, branchId }, fn);
  const policy = async (companyId: string, code: string, accrualRule: string, o: { validTo?: string; branchId?: string } = {}) => {
    const r = await env.admin.query(`INSERT INTO app.leave_policy (id, company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
      VALUES ($1, $2, $3, $4, $4, $5::jsonb, '2000-01-01', $6) RETURNING id`,
    [crypto.randomUUID(), companyId, o.branchId ?? null, code, accrualRule, o.validTo ?? null]);
    return r.rows[0].id as string;
  };
  const ledger = async (s: Scenario, o: { units: string; type: string; source: string; sourceType?: string; reversalOf?: string; reason?: string | null }) => {
    const r = await env.admin.query(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
      event_type, source_type, source_id, reversal_of_id, idempotency_key, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, s.employee, s.policy, s.date, o.units, o.type, o.sourceType ?? 'LEAVE_REQUEST',
      o.source, o.reversalOf ?? null, crypto.randomUUID(), o.reason ?? null]);
    return r.rows[0].id as string;
  };

  it('법정 INSERT 가 v1 모양이 아니거나 valid_to·branch_id 가 있으면 23514, 옛 {} 정책은 지점·종료일이 있어도 된다', async () => {
    for (const bad of ['{"accrual":"STATUTORY_MONTHLY"}', '{"v":1,"unit":"DAY","accrual":"STATUTORY_MONTHLY"}',
      '{"v":2,"unit":"HOUR","accrual":"STATUTORY_MONTHLY"}', '{"v":1,"unit":"HOUR","accrual":"STATUTORY_MONTHLY","extra":true}']) {
      await expect(policy(env.seed.companyBId, `BAD_${crypto.randomUUID()}`, bad)).rejects.toMatchObject({ code: '23514' });
    }
    await expect(policy(env.seed.companyBId, 'BAD_TO', rule('STATUTORY_MONTHLY'), { validTo: '2030-12-31' })).rejects.toMatchObject({ code: '23514' });
    await expect(policy(env.seed.companyAId, 'BAD_BR', rule('STATUTORY_MONTHLY'), { branchId: env.seed.branchAId })).rejects.toMatchObject({ code: '23514' });
    await policy(env.seed.companyAId, 'LEGACY_BR', '{}', { validTo: '2030-12-31', branchId: env.seed.branchAId });
  });

  it('법정 정책은 회사·종류마다 하나 — 두 번째 INSERT 는 23505, 다른 종류·다른 회사는 된다', async () => {
    await policy(env.seed.companyAId, 'STATUTORY_ANNUAL', rule('STATUTORY_ANNUAL'));
    await expect(policy(env.seed.companyAId, 'STATUTORY_ANNUAL_2', rule('STATUTORY_ANNUAL'))).rejects.toMatchObject({ code: '23505' });
    await policy(env.seed.companyAId, 'STATUTORY_MONTHLY', rule('STATUTORY_MONTHLY'));
    await policy(env.seed.companyBId, 'STATUTORY_ANNUAL', rule('STATUTORY_ANNUAL'));
  });

  it('법정 행의 accrual_rule 변경·취소는 23514 이고 행은 그대로, 이름 변경은 된다, 옛 {} → 법정 변경도 23514', async () => {
    const id = (await env.admin.query(`SELECT id FROM app.leave_policy WHERE company_id = $1 AND code = 'STATUTORY_ANNUAL'`,
      [env.seed.companyAId])).rows[0].id as string;
    await expect(env.admin.query(`UPDATE app.leave_policy SET accrual_rule = '{}' WHERE id = $1`, [id])).rejects.toMatchObject({ code: '23514' });
    await expect(env.admin.query(`UPDATE app.leave_policy SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험'
      WHERE id = $1`, [id, env.seed.memberAId])).rejects.toMatchObject({ code: '23514' });
    const row = (await env.admin.query(`SELECT accrual_rule, cancelled_at FROM app.leave_policy WHERE id = $1`, [id])).rows[0];
    expect(row).toEqual({ accrual_rule: { v: 1, unit: 'HOUR', accrual: 'STATUTORY_ANNUAL' }, cancelled_at: null });
    await env.admin.query(`UPDATE app.leave_policy SET name = '연차' WHERE id = $1`, [id]);
    const legacy = await policy(env.seed.companyBId, `LEGACY_${crypto.randomUUID()}`, '{}');
    await expect(env.admin.query(`UPDATE app.leave_policy SET accrual_rule = $2::jsonb WHERE id = $1`,
      [legacy, rule('STATUTORY_MONTHLY')])).rejects.toMatchObject({ code: '23514' });
  });

  it('역분개는 원 행마다 한 번 — 두 번째는 23505', async () => {
    const s = await seedScenario(env, { date: '2026-04-01' });
    const use = await ledger(s, { units: '-8', type: 'USE', source: s.leave });
    await ledger(s, { units: '8', type: 'USE', source: s.leave, reversalOf: use });
    await expect(ledger(s, { units: '8', type: 'USE', source: s.leave, reversalOf: use })).rejects.toMatchObject({ code: '23505' });
  });

  it('비법정 게시 휴가: 역분개 없는 USE 가 있으면 UPDATE 는 POSTED_LEAVE_IMMUTABLE, 역분개 뒤에는 된다', async () => {
    const s = await seedScenario(env, { date: '2026-04-02' });
    const update = () => env.admin.query(`UPDATE app.leave_request SET units = '2' WHERE id = $1`, [s.leave]);
    await update();
    const use = await ledger(s, { units: '-2', type: 'USE', source: s.leave });
    await expect(update()).rejects.toMatchObject({ code: '23514', message: 'POSTED_LEAVE_IMMUTABLE' });
    await expect(asA(c => c.query(`UPDATE app.leave_request SET units = '3' WHERE id = $1`, [s.leave])))
      .rejects.toMatchObject({ code: '23514', message: 'POSTED_LEAVE_IMMUTABLE' });
    await ledger(s, { units: '2', type: 'USE', source: s.leave, reversalOf: use });
    await update();
    expect((await env.admin.query(`SELECT units FROM app.leave_request WHERE id = $1`, [s.leave])).rows[0].units).toBe('2.0000');
  });

  it('leave_period_closed: ATTENDANCE·PAYROLL 마감 월(다른 지점 행 포함)이면 true, 그 밖은 false, 요청 컨텍스트가 없으면 42501', async () => {
    const lock = (companyId: string, type: string, month: string, o: { locked?: boolean; branchId?: string } = {}) =>
      env.admin.query(`INSERT INTO app.module_closing_lock (id, company_id, branch_id, module_type, lock_year_month, is_locked)
        VALUES ($1, $2, $3, $4, $5, $6)`, [crypto.randomUUID(), companyId, o.branchId ?? null, type, month, o.locked ?? true]);
    await lock(env.seed.companyAId, 'ATTENDANCE', '2027-05-01');
    await lock(env.seed.companyAId, 'PAYROLL', '2027-07-01', { branchId: branch2 });
    await lock(env.seed.companyAId, 'ATTENDANCE', '2027-09-01', { locked: false });
    await lock(env.seed.companyAId, 'SALES', '2027-10-01');
    await lock(env.seed.companyBId, 'ATTENDANCE', '2027-11-01');
    const closed = (from: string, to: string) => asA(async c =>
      (await c.query('SELECT app.leave_period_closed($1::date, $2::date) AS v', [from, to])).rows[0].v, env.seed.branchAId);
    expect(await closed('2027-05-10', '2027-05-10')).toBe(true);
    expect(await closed('2027-04-30', '2027-05-01')).toBe(true);
    expect(await closed('2027-04-01', '2027-04-30')).toBe(false);
    expect(await closed('2027-07-15', '2027-07-15')).toBe(true);
    expect(await closed('2027-09-15', '2027-09-15')).toBe(false);
    expect(await closed('2027-10-15', '2027-10-15')).toBe(false);
    expect(await closed('2027-11-15', '2027-11-15')).toBe(false);
    const raw = await getPool().connect();
    try {
      await expect(raw.query(`SELECT app.leave_period_closed('2027-05-10', '2027-05-10')`)).rejects.toMatchObject({ code: '42501' });
    } finally {
      raw.release();
    }
  });

  it('부여 기록: 미취소 (직원·정책·부여일) 중복은 23505, 취소 뒤에는 다시 된다, 다른 지점 사용자·다른 회사는 0행, 0시간은 23514', async () => {
    const s = await seedScenario(env, { date: '2026-04-03', branchId: branch2 });
    const insert = (hours = 8) => asA(c => c.query(`INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id,
      leave_policy_id, basis, grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, 'MONTHLY_ACCRUAL', '2026-02-01', '2026-12-31', $5)
      RETURNING id`, [env.seed.companyAId, branch2, s.employee, s.policy, hours]));
    const first = (await insert()).rows[0].id as string;
    await expect(insert()).rejects.toMatchObject({ code: '23505' });
    await expect(insert(0)).rejects.toMatchObject({ code: '23514' });
    const seen = async (userId: string, companyId: string, branchId: string | null) => (await withRequest({ user_id: userId, companyId, branchId },
      c => c.query('SELECT id FROM app.leave_entitlement_check WHERE id = $1', [first]))).rows.length;
    expect(await seen(env.seed.userAId, env.seed.companyAId, null)).toBe(1);
    expect(await seen(env.seed.userAId, env.seed.companyAId, env.seed.branchAId)).toBe(0);
    expect(await seen(env.seed.userBId, env.seed.companyBId, null)).toBe(0);
    await asA(c => c.query(`UPDATE app.leave_entitlement_check SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '정정'
      WHERE id = $1`, [first, env.seed.memberAId]));
    expect((await insert()).rows).toHaveLength(1);
  });

  it('ADJUST 사유가 null·빈칸·공백·501자면 23514, 1~500자는 되고, ADJUST 가 아니면 사유 없이 된다', async () => {
    const s = await seedScenario(env, { date: '2026-04-04' });
    const adjust = (reason: string | null) => ledger(s, { units: '8', type: 'ADJUST', source: crypto.randomUUID(), sourceType: 'HR_ADJUST', reason });
    for (const bad of [null, '', '   ', 'x'.repeat(501)]) await expect(adjust(bad)).rejects.toMatchObject({ code: '23514' });
    await adjust('입사 전 사용분');
    await adjust('x'.repeat(500));
    await ledger(s, { units: '8', type: 'ACCRUAL', source: crypto.randomUUID(), sourceType: 'ENTITLEMENT_CHECK' });
  });

  it('실행 주체 표: 자기 회사 upsert 는 되고 다른 회사 id INSERT 는 42501, 다른 회사 사용자도 읽는다(select using true)', async () => {
    const upsert = `INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)
      ON CONFLICT (company_id) DO UPDATE SET actor_member_id = excluded.actor_member_id, updated_at = clock_timestamp()`;
    await asA(c => c.query(upsert, [env.seed.companyAId, env.seed.memberAId]));
    await asA(c => c.query(upsert, [env.seed.companyAId, env.seed.memberAId]));
    await expect(asA(c => c.query(`INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)`,
      [env.seed.companyBId, env.seed.memberAId]))).rejects.toMatchObject({ code: '42501' });
    const read = await withRequest({ user_id: env.seed.userBId, companyId: env.seed.companyBId },
      c => c.query('SELECT company_id FROM app.leave_accrual_route'));
    expect(read.rows.map(r => r.company_id)).toEqual([env.seed.companyAId]);
  });

  it('새 표 두 개는 FORCE RLS 이고 PUBLIC 은 leave_period_closed 를 실행할 수 없다', async () => {
    const rel = await env.admin.query(`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE oid IN ('app.leave_entitlement_check'::regclass, 'app.leave_accrual_route'::regclass) ORDER BY relname`);
    expect(rel.rows).toEqual([
      { relname: 'leave_accrual_route', relrowsecurity: true, relforcerowsecurity: true },
      { relname: 'leave_entitlement_check', relrowsecurity: true, relforcerowsecurity: true },
    ]);
    const fn = await env.admin.query(`SELECT has_function_privilege('public', 'app.leave_period_closed(date,date)', 'EXECUTE') AS v`);
    expect(fn.rows[0].v).toBe(false);
  });
});
```

- 시험 순서가 뜻이 있다: 첫 시험의 `BAD_BR`(회사 A 월차)은 회사 A 에 법정 월차가 생기기 전에 돌아야 23514(CHECK)를 본다. 시험 순서를 바꾸지 않는다.

### §2 새 파일 db/migrations/0073_leave_accrual.sql (아래 그대로)

```sql
-- 0073_leave_accrual.sql: PGR151 PG 연차 발생·잔여·승인 차감 스키마 (설계 pg-leave-accrual SPEC §1·§2·§5·§7)

-- 1. 법정 정책(SPEC §1): 모양 고정, 회사·종류마다 하나, 규칙 변경·취소 금지
alter table app.leave_policy add constraint leave_policy_statutory_shape check (
  coalesce(accrual_rule->>'accrual', '') not in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY')
  or (accrual_rule = jsonb_build_object('v', 1, 'unit', 'HOUR', 'accrual', accrual_rule->>'accrual')
      and valid_to is null and branch_id is null)
);
create unique index leave_policy_statutory_one on app.leave_policy(company_id, (accrual_rule->>'accrual'))
  where cancelled_at is null and accrual_rule->>'accrual' in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY');

create function app.guard_statutory_leave_policy() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if coalesce(old.accrual_rule->>'accrual', '') in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY') then
    if new.accrual_rule is distinct from old.accrual_rule or new.cancelled_at is not null then
      raise exception using errcode = '23514', message = 'STATUTORY_LEAVE_POLICY_IMMUTABLE';
    end if;
  elsif coalesce(new.accrual_rule->>'accrual', '') in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY') then
    raise exception using errcode = '23514', message = 'STATUTORY_LEAVE_POLICY_IMMUTABLE';
  end if;
  return new;
end; $$;
create trigger statutory_leave_policy_guard before update on app.leave_policy
  for each row execute function app.guard_statutory_leave_policy();

-- 2. 원장(SPEC §5·§7): 조정 사유, 역분개는 원 행마다 한 번
alter table app.leave_ledger add column reason text;
alter table app.leave_ledger add constraint leave_ledger_adjust_reason check (
  event_type <> 'ADJUST' or char_length(btrim(coalesce(reason, ''))) between 1 and 500
);
create unique index leave_ledger_single_reversal on app.leave_ledger(company_id, reversal_of_id)
  where reversal_of_id is not null;

-- 3. 부여 기록(SPEC §2). _record_template 은 0001 끝에서 지워져 0018_budget.sql 처럼 공통 열을 풀어 쓴다
create table app.leave_entitlement_check (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  tax_unit_id uuid,
  employee_id uuid not null,
  leave_policy_id uuid not null,
  basis text not null check (basis in ('MONTHLY_ACCRUAL', 'ANNIVERSARY', 'FISCAL_PRORATED', 'FISCAL_ANNUAL', 'LOW_ATTENDANCE_MONTHLY')),
  grant_date date not null,
  expire_date date not null,
  granted_hours integer not null check (granted_hours > 0),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  unique (company_id, id),
  check (expire_date >= grant_date),
  check ((cancelled_at is null and cancelled_by is null and cancel_reason is null)
      or (cancelled_at is not null and cancelled_by is not null and nullif(btrim(cancel_reason), '') is not null)),
  foreign key (company_id, employee_id) references app.employee(company_id, id),
  foreign key (company_id, leave_policy_id) references app.leave_policy(company_id, id)
);
create unique index leave_entitlement_check_once
  on app.leave_entitlement_check(company_id, employee_id, leave_policy_id, grant_date) where cancelled_at is null;
create index leave_entitlement_check_policy on app.leave_entitlement_check(company_id, leave_policy_id);

alter table app.leave_entitlement_check owner to cobil_owner;
alter table app.leave_entitlement_check enable row level security;
alter table app.leave_entitlement_check force row level security;
create policy company_branch_scope on app.leave_entitlement_check
  using (company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
revoke all on app.leave_entitlement_check from cobil_app;
grant select, insert, update on app.leave_entitlement_check to cobil_app;
create trigger enforce_scope before insert or update on app.leave_entitlement_check
  for each row execute function app.enforce_scope_company();
create trigger touch_audit before update on app.leave_entitlement_check
  for each row execute function app.touch_audit_columns();
create trigger audit_mutation after insert or update or delete on app.leave_entitlement_check
  for each row execute function app.record_audit_event();

-- 4. 발생 실행 주체(SPEC §2). 정책은 0054_autopay.sql 의 subscription_renewal_route 와 같다
create table app.leave_accrual_route (
  company_id uuid primary key references app.company(id),
  actor_member_id uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table app.leave_accrual_route owner to cobil_owner;
alter table app.leave_accrual_route enable row level security;
alter table app.leave_accrual_route force row level security;
create policy lar_select on app.leave_accrual_route
  for select to cobil_app using (true);
create policy lar_insert on app.leave_accrual_route
  for insert to cobil_app with check (company_id = app.current_company_id());
create policy lar_update on app.leave_accrual_route
  for update to cobil_app
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());
grant select, insert, update on app.leave_accrual_route to cobil_app;

-- 5. 게시 휴가 가드(SPEC §5): 역분개 없는 USE 가 있을 때만 막는다. 세션·회사 검사 줄은 0015 그대로
create or replace function app.guard_posted_attendance_leave() returns trigger
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if session_user = 'cobil_app' and app.current_company_id() is distinct from old.company_id then
    raise exception using errcode = '42501', message = 'ATTENDANCE_CONTEXT_REQUIRED';
  end if;
  if exists (select 1 from app.leave_ledger l where l.company_id = old.company_id
    and l.source_type = 'LEAVE_REQUEST' and l.source_id = old.id and l.event_type = 'USE'
    and l.reversal_of_id is null
    and not exists (select 1 from app.leave_ledger r where r.company_id = l.company_id and r.reversal_of_id = l.id)) then
    raise exception using errcode = '23514', message = 'POSTED_LEAVE_IMMUTABLE';
  end if;
  return coalesce(new, old);
end; $$;

-- 6. 마감 확인(SPEC §5): 0015 attendance_assert_open 의 마감 조회와 같다. 다른 지점 마감 행도 보이게 정의자
create function app.leave_period_closed(p_from date, p_to date) returns boolean
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare cid uuid := app.current_company_id();
begin
  if cid is null or app.current_request_id() is null then
    raise exception using errcode = '42501', message = 'LEAVE_CONTEXT_REQUIRED';
  end if;
  return exists (select 1 from app.module_closing_lock m where m.company_id = cid
    and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null
    and date_trunc('month', m.lock_year_month)::date between
      date_trunc('month', p_from)::date and date_trunc('month', p_to)::date);
end; $$;

revoke all on function app.guard_statutory_leave_policy(), app.leave_period_closed(date, date) from public;
grant execute on function app.guard_statutory_leave_policy(), app.leave_period_closed(date, date) to cobil_app;
```

- 파일은 UTF-8(BOM 없이)·LF 로 저장한다. 셸 리다이렉트(`>`·`Set-Content`)로 쓰지 말고 편집 도구로 만든다(한글 주석이 ?? 로 깨진 전례).
- 0073 의 `guard_posted_attendance_leave` 조건은 SPEC §5 의 글자 그대로다. `exists` 안의 `l.reversal_of_id is null` 과 `not exists (... r.reversal_of_id = l.id)` 두 줄 중 어느 것도 빼지 않는다.

### §3 확인·보고·커밋

- verify 를 포그라운드로 한 번에 돌린다(WSL Postgres 는 떠 있다). 하나라도 실패하면 고친 뒤 처음부터 다시 돌린다.
- REPORT_PGR151-LVA.md 에 쓴다: ① §1 시험을 0073 없이 돌렸을 때의 실패 수 ② verify 명령마다 마지막 요약 줄 ③ `wc -l` 로 두 파일 줄 수 ④ "남은 막음" 표 — 없음 ⑤ "운영 적용 전 확인" 한 줄: 운영 PG 에 `select count(*) from app.leave_ledger where event_type = 'ADJUST'` 가 0 이어야 0073 의 CHECK 추가가 성공한다(이 계약은 운영 DB 를 조회하지 않는다).
- 아래 커밋을 한 번 한다(두 파일 + REPORT, PLAN.md 제외):

git commit -m "feat(hr): PGR151 연차 발생 스키마 0073 — 부여 기록·실행 주체 표, 법정 정책 가드, 역분개 한 번, 마감 확인 함수"

## 허용

- §1 시험 파일과 §2 마이그레이션 파일 새로 만들기, REPORT 쓰기, §3 의 커밋 한 번.

## 금지

- 기존 마이그레이션 0001~0072 수정 금지. 특히 db/migrations/0015_attendance.sql:93-106 원문은 그대로 두고 0073 에서 create or replace 로만 바꾼다.
- 0073 의 CHECK 를 `not valid` 로 만들거나, 시험이 빨갛다고 CHECK·트리거·유일 색인 하나를 빼는 쉬운 길 금지. 시험 단언(23505·23514·42501·POSTED_LEAVE_IMMUTABLE·toBe 값)을 바꾸거나 지우거나 it.skip 하는 것 금지.
- tests/pg/fixtures/pgr5_attendance_fixture.ts:67 seedScenario 와 tests/pg/fixtures/seed.ts:25 수정 금지(다른 시험이 쓴다). 필요한 준비는 §1 시험 파일 안에서만 한다.
- 운영 DB 적용(`npm run db:migrate` 를 운영 주소로, PG_ADMIN_URL·PG_APP_URL 운영 값 사용)·push 금지. 시험이 만드는 임시 DB 만 쓴다.
- verify 의 시험 파일 목록 줄이기·시험 시간 제한 변경 금지. owns 밖 파일 수정 금지. PLAN.md:1 수정 금지. BOM 금지.
