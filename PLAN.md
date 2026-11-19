---
intent: "PGR110-PERMGUARD: 권한 부여·회수 DB 함수 app.manage_permission 에 안전장치를 넣는다(작업목록 14번). PGR105 가 이 함수의 첫 src 호출부(src/server/members/permissions.ts:165,177)가 되면서, TS 에만 있던 규칙(대표만 권한 관리·대표 권한 보호·자기 자신 금지·행위 소문자)을 DB 에도 둔다"
risk: high
base: d5b89eac
bundle: "DB 함수·PG 시험만 바꾸는 보안 계약 — 다음 계약 PGR107(화면·훅)과 파일·검증 종류가 달라 묶으면 verify 가 섞이고, PGR107 전에 먼저 들어가야 한다"
owns:
  - db/migrations/0070_manage_permission_guards.sql
  - tests/pg/pgr110_manage_permission_guards.test.ts
  - REPORT_PGR110-PERMGUARD.md
owns_source: "클로드 조사(11-20, d5b89eac). 현재 함수는 db/migrations/0068_manage_permission_revoke_fix.sql:2-52. 관문(:25-29)이 app.can(…,'manage','permission') 을 받는데 DB app.can(db/migrations/0002_hardening.sql:43-70)의 manage 는 grant·revoke 를 포함한다(:56) — TS 는 manage 가 grant·revoke 를 포함하지 않는다(src/lib/authz/actionMatches.ts:1-11). 대표 판정은 TS isCompanyOwner(src/server/members/permissions.ts:42-57 — action '*' resource '*' scope COMPANY)이다. permission_grant 테이블(db/migrations/0001_init.sql:193-204)에는 action 검사 제약이 없다."
tests_checked:
  - "manage_permission 을 부르는 시험: tests/pg/pgr104_manage_permission_revoke.test.ts(R1 대표가 읽기전용 회원에게 read|sales_order 부여·회수, R2 다른 회원 grant id, R3 재회수, R4 다른 회사 문맥, R5 권한 없는 회원 부여 거부), tests/pg/pgr105_member_permissions.test.ts·tests/pg/pgr106_member_access.test.ts(대표가 다른 직원에게 소문자 행위 부여·회수). 셋 다 대표가 남에게 소문자 행위를 주고 회수하므로 새 장치에 걸리지 않는다 — verify 에 셋 다 넣는다"
  - "permission_grant 에 대문자 action 을 넣는 시드·시험 없음(tests/pg 전체 grep 'READ' 등은 access_log·audit 테이블뿐)"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pgr110_manage_permission_guards.test.ts tests/pg/pgr104_manage_permission_revoke.test.ts tests/pg/pgr105_member_permissions.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/db.test.ts && npx tsc --noEmit -p . && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR110-PERMGUARD — 권한 관리 DB 함수 안전장치

## 확정 사실(클로드 조사, 다시 조사하지 마라)

- 지금 함수 본문은 `db/migrations/0068_manage_permission_revoke_fix.sql:2-52`, 권한 부여는 `:31-35`, 회수는 `:36-48`.
- `app.can(actor, 'admin', {type:'permission'})` 는 그 회원에게 action `'*'` 또는 `'admin'` 인 유효 grant 가 있을 때만 참이다(0002_hardening.sql:52-56 — manage 분기 목록에 'admin' 이 없다). 그래서 관문을 이것 하나로 바꾸면 manage 만 가진 회원은 권한을 주거나 회수할 수 없다.
- 시험 고정값: `initTestDb`(tests/pg/fixtures/pgr3_0_fixture.ts)가 `env.seed.companyAId·userAId·memberAId`(회사 A 대표, `*`/`*` grant 보유), `env.seed.companyBId·userBId·memberBId`(회사 B 대표), `env.readOnlyUserAuthId·readOnlyMemberId`(회사 A, read|party 만)를 준다. 앱 연결은 `user: 'cobil_app'`, 요청 문맥은 트랜잭션 안에서 `SELECT app.begin_request(<auth user id>, <company id>, NULL)`. 쓰는 법은 tests/pg/pgr104_manage_permission_revoke.test.ts:1-60 을 그대로 따른다.

## 할 일

### §1 실패하는 시험 먼저

새 파일 `tests/pg/pgr110_manage_permission_guards.test.ts`(구조는 pgr104 시험 :1-35 과 같게: initTestDb('pgr110pg'), cobil_app 연결 appClient, adminConfig 연결 adminClient, afterAll 정리). 거부 시험마다 트랜잭션을 열고 begin_request 후 호출이 `rejects.toThrow(<정규식>)` 인지 보고 ROLLBACK 한 뒤, adminClient 로 **행 수 또는 그 행이 그대로인지**를 단언한다.

- G1 `manage 만 가진 회원은 권한을 줄 수 없다`: adminClient 로 readOnlyMemberId 에게 `('manage','permission','COMPANY', valid_from = clock_timestamp() - interval '1 hour')` grant 를 넣는다. readOnlyUserAuthId 문맥에서 `manage_permission('GRANT', companyAId, memberAId, 'read', 'sales_order', 'COMPANY', NULL, NULL)` → `/권한 관리 권한이 없습니다/`. 뒤에 memberAId 의 `read|sales_order` 행 수 0.
- G2 `manage 만 가진 회원은 권한을 회수할 수 없다`: G1 의 회원 문맥에서 memberAId 의 seed `read|party` grant id(adminClient 로 조회)를 REVOKE(`'read','party'`) → `/권한 관리 권한이 없습니다/`. 그 행 cancelled_at 이 null.
- G3 `대표 권한('*' 행위·'*' 자원·admin 행위)은 줄 수 없다`: userAId 문맥에서 readOnlyMemberId 에게 `('*','*')`, `('admin','permission')`, `('read','*')` 세 번 GRANT(각각 트랜잭션 따로) → 셋 다 `/대표 권한은 이 함수로 줄 수 없습니다/`. 뒤에 readOnlyMemberId 의 `action in ('*','admin') or resource_type = '*'` 행 수 0.
- G4 `자기 자신에게는 주거나 회수할 수 없다`: userAId 문맥에서 memberAId 에게 `('read','sales_order')` GRANT → `/자기 자신의 권한은 바꿀 수 없습니다/`. 그리고 memberAId 의 seed `read|party` grant id 를 REVOKE(`'read','party'`) → 같은 문구, 그 행 cancelled_at null.
- G5 `대표 권한 행은 회수할 수 없다`: adminClient 로 readOnlyMemberId 에게 `('*','*','COMPANY', valid_from = clock_timestamp() - interval '1 hour')` grant 를 넣고(id 보관), userAId 문맥에서 `manage_permission('REVOKE', companyAId, readOnlyMemberId, '*', '*', 'COMPANY', NULL, <그 id>)` → `/회사 대표 권한은 회수할 수 없습니다/`. 그 행 cancelled_at null. 시험 끝에 adminClient 로 그 행을 지운다(뒤 시험에 영향 없게).
- G6 `행위 이름은 소문자만`: userAId 문맥에서 readOnlyMemberId 에게 `('READ','sales_order')` GRANT → `/행위 이름은 소문자여야 합니다/`. 그리고 adminClient 로 `('Read','sales_order')` 직접 INSERT 가 `/permission_grant_action_lower/` 로 실패한다.
- G7 `다른 회사의 grant id 는 회수할 수 없다`: adminClient 로 memberBId 의 grant 하나(id·action·resource_type)를 조회해, userAId·companyAId 문맥에서 `REVOKE, companyAId, memberBId, <그 행 action>, <그 행 resource_type>, 'COMPANY', NULL, <id>` → `/회수할 권한이 없습니다/`. 그 행 cancelled_at null.
- G8 `회수할 때 행위·자원 이름이 행과 다르면 거부`: userAId 문맥에서 readOnlyMemberId 에게 `('read','sales_order')` 를 GRANT 해 id 를 받고, 같은 트랜잭션에서 `REVOKE, companyAId, readOnlyMemberId, 'update', 'sales_order', 'COMPANY', NULL, <id>` → `/회수할 권한이 없습니다/`. ROLLBACK.
- G9 `대표는 남에게 소문자 권한을 주고 회수할 수 있다(회귀)`: userAId 문맥에서 readOnlyMemberId 에게 `('read','sales_order')` GRANT 후 같은 값으로 REVOKE, COMMIT. adminClient 로 그 행 cancelled_at not null·cancelled_by = memberAId 확인.

이 파일만 만든 상태에서 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr110_manage_permission_guards.test.ts` 를 돌려 G1~G8 이 실패하는 것을 보고서에 적는다(G9 는 통과).

### §2 마이그레이션 0070

새 파일 `db/migrations/0070_manage_permission_guards.sql`. 0068 의 함수를 아래로 바꾸고 제약을 하나 더한다. 내용은 정확히 아래와 같다.

```sql
-- PGR110: 권한 부여·회수 함수 안전장치 — 대표(admin 이상)만 권한 관리, 대표 권한 부여·회수 금지, 자기 자신 금지, 행위 소문자, 회수 시 행 값 일치. 운영 DB 기존 행은 검사하지 않는다(NOT VALID).
create or replace function app.manage_permission(
  p_action text,
  p_company_id uuid,
  p_member_id uuid,
  p_action_name text,
  p_resource_type text,
  p_scope_type text,
  p_scope_id uuid default null,
  p_grant_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'permission')) then
    raise exception '권한 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_member_id = v_cur_actor then
    raise exception '자기 자신의 권한은 바꿀 수 없습니다 (member: %)', p_member_id;
  end if;

  if p_action_name is null or p_action_name != lower(p_action_name) then
    raise exception '행위 이름은 소문자여야 합니다: %', p_action_name;
  end if;

  if p_action = 'GRANT' then
    if p_action_name in ('*', 'admin') or p_resource_type = '*' then
      raise exception '대표 권한은 이 함수로 줄 수 없습니다 (action: %, resource: %)', p_action_name, p_resource_type;
    end if;
    v_id := coalesce(p_grant_id, app.uuidv7());
    insert into app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
    values (v_id, p_company_id, p_member_id, p_action_name, p_resource_type, p_scope_type, p_scope_id, clock_timestamp());
    return v_id;
  elsif p_action = 'REVOKE' then
    if exists (
      select 1 from app.permission_grant
      where id = p_grant_id and company_id = p_company_id and member_id = p_member_id
        and action = '*' and resource_type = '*'
    ) then
      raise exception '회사 대표 권한은 회수할 수 없습니다 (grant: %)', p_grant_id;
    end if;
    update app.permission_grant
    set cancelled_at = clock_timestamp(),
        cancelled_by = v_cur_actor,
        cancel_reason = '권한 회수',
        valid_to = clock_timestamp()
    where id = p_grant_id
      and company_id = p_company_id
      and member_id = p_member_id
      and action = p_action_name
      and resource_type = p_resource_type
      and cancelled_at is null;
    if not found then
      raise exception '회수할 권한이 없습니다 (grant: %, member: %)', p_grant_id, p_member_id;
    end if;
    return p_grant_id;
  else
    raise exception '지원하지 않는 권한 관리 액션입니다: %', p_action;
  end if;
end; $$;

grant execute on function app.manage_permission(text, uuid, uuid, text, text, text, uuid, uuid) to cobil_app;

alter table app.permission_grant add constraint permission_grant_action_lower check (action = lower(action)) not valid;
```

### §3 확인·보고·커밋

- frontmatter 의 verify 를 이 폴더에서 포그라운드로 돌려 종료 코드를 적는다.
- `REPORT_PGR110-PERMGUARD.md`: §1 실패 출력 요약(시험 이름별 실패/통과), 바꾼 파일, verify 결과(통과·실패 시험 수), "운영 DB 에는 0068·0069 와 함께 사장님 승인 뒤 적용" 한 줄.
- 커밋: `git add db/migrations/0070_manage_permission_guards.sql tests/pg/pgr110_manage_permission_guards.test.ts REPORT_PGR110-PERMGUARD.md` 후 아래 커밋 한 번.

git commit -m "PGR110-PERMGUARD: 권한 관리 DB 함수 안전장치(대표만·대표 권한 보호·자기 자신 금지·행위 소문자, 0070)"

## 허용

- owns 의 3개 파일 새로 만들기, 위 커밋 한 번.

## 금지

- db/migrations/0001~0069 마이그레이션 파일 수정 금지(특히 db/migrations/0068_manage_permission_revoke_fix.sql:1 과 db/migrations/0002_hardening.sql:43 의 app.can 은 그대로 둔다). 운영 DB 에 적용하는 명령(supabase db push, 원격 psql 접속) 금지.
- tests/pg/pgr104_manage_permission_revoke.test.ts:1·tests/pg/pgr105_member_permissions.test.ts:1·tests/pg/pgr106_member_access.test.ts:1 등 기존 시험 수정 금지(owns 밖). 기존 시험이 실패하면 고치지 말고 실패 이름과 출력을 보고서에 적고 멈춘다.
- 시험 단언 완화 금지(rejects 를 resolves 로, 정규식을 `/./` 로, skip). src/server/members/permissions.ts:165 의 호출 방식 변경 금지(owns 밖).
- push·병합·리베이스 금지. owns 밖 파일 수정 금지(src/data/landing/slotManifest.generated.ts:1 포함).
