---
intent: "PGR113-MEMBERSHIPGUARD: DB 함수 app.manage_membership 의 UPDATE 가 p_member_id 를 보지 않아, 멤버십 관리 권한만 있으면 같은 회사 다른 회원(회사 대표 포함)의 멤버십을 번호만으로 정지할 수 있고 없는 번호도 성공으로 돌려준다(작업목록 10번, 보안). TS(guardMemberChange)만 막고 DB 는 열려 있다. 0071 로 DB 에도 회원 일치·자기 자신 금지·대표 보호·없는 행 거부를 넣는다. 묶음 §: 송장 추적 갱신이 없는 /api/v2/usage/monthly 를 불러 늘 404 → 요금 안내가 '알 수 없음'으로만 뜨던 결함(작업목록 8번)을 실제 라우트 /api/usage/monthly 로 바로잡는다"
risk: high
base: a5dd5fba
bundle: "보안 DB 함수 보강에 작업목록 8번(사용량 주소 한 줄)을 §3 로 묶음"
owns:
  - db/migrations/0071_manage_membership_guards.sql
  - tests/pg/pgr113_manage_membership_guards.test.ts
  - src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts
  - src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all a5dd5fba). manage_membership 최신 정의는 db/migrations/0002_hardening.sql:73 (0003~0070 에 재정의 없음, grep). UPDATE 분기는 where id = p_membership_id and company_id = p_company_id 뿐이고 not found 검사가 없다. src 호출부는 src/server/members/access.ts:30 한 곳(guardMemberChange 로 맞춘 targetId·membershipId 를 넘김). CREATE 호출은 tests/pg/permissions.test.ts:49·71·94·117 뿐. 대표 판정은 0070 과 같이 permission_grant 의 action='*' resource_type='*' 행. 시드: tests/pg/fixtures/seed.ts:4 SeedData(memberAId=회사 A 대표 '*'/'*', memberNoPermId=A 직원, memberBId=B 대표), 멤버십 3행 seed.ts:75. tests/pg/fixtures/pgr3_0_fixture.ts:113~129 readOnlyMemberId(A 직원, 멤버십 ACTIVE 1행). 사용량: runTrackingRefresh.ts:27 이 /api/v2/usage/monthly 를 부르지만 src/app/api/v2 에 usage 폴더가 없고(ls), 같은 응답 해석기 parseUsageResponse 를 쓰는 설정 화면 src/components/settings/usage/useUsageMonthly.ts:30 은 /api/usage/monthly(src/app/api/usage/monthly/route.ts)를 부른다. 주소는 PGR31-LU4(656503d0)에서 바뀌었다"
tests_checked:
  - "tests/pg/pgr106_member_access.test.ts A1~A8(라우트로 정지·재개) — 맞는 회원·멤버십 번호를 넘기므로 그대로 통과해야 한다(수정 금지)"
  - "tests/pg/permissions.test.ts:44~130 CREATE 시험 — CREATE 분기는 바꾸지 않으므로 그대로 통과(수정 금지)"
  - "runTrackingRefresh.test.ts:26·132·143 의 주소 비교 문자열은 호출 주소를 따라 바꾼다(단언 완화 아님 — 주소가 틀리면 목이 다른 분기로 가서 시험이 실패한다)"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr113_manage_membership_guards.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/permissions.test.ts tests/pg/pgr110_manage_permission_guards.test.ts && npx vitest run "src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts" && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR113-MEMBERSHIPGUARD — 멤버십 변경 DB 함수 안전장치

이 계약의 커밋 명령: `git commit -m "PGR113-MEMBERSHIPGUARD: 멤버십 변경 DB 함수에 회원 일치·자기 자신 금지·대표 보호·없는 행 거부(0071), 송장 추적 사용량 주소 바로잡음"`

## 할 일 (순서대로)

### §1 실패하는 시험 먼저 — tests/pg/pgr113_manage_membership_guards.test.ts (새 파일)

틀은 tests/pg/pgr110_manage_permission_guards.test.ts:1~41 을 글자 그대로 따른다(import, initTestDb 접두어만 `'pgr113pg'`, describe 이름 `'pgr113 manage_membership guards'`, appClient·adminClient 연결, withActorTx). 멤버십 번호는 adminClient 로 `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1` 로 읽는다. 시험 6건, 이름 글자 그대로:

- `M1 회원 번호와 멤버십 번호가 어긋나면 거부하고 그 멤버십은 그대로다` — 행위자 env.seed.userAId(대표). `SELECT app.manage_membership('UPDATE', $1, $2, NULL, 'SUSPENDED', NULL, NULL, $3)` 에 $1=env.readOnlyMemberId, $2=env.seed.companyAId, $3=memberNoPermId 의 멤버십 번호. `rejects.toThrow(/멤버십을 찾을 수 없습니다/)`. 뒤에 adminClient 로 memberNoPermId 멤버십 status 가 'ACTIVE' 인지 단언.
- `M2 회사 대표의 멤버십은 멤버십 관리자도 바꿀 수 없다` — adminClient 로 readOnlyMemberId 에 `('manage', 'membership', 'COMPANY')` 권한 행을 넣는다(pgr110 시험 G1 의 INSERT 문 모양, valid_from clock_timestamp() - interval '1 hour'). 행위자 env.readOnlyUserAuthId 가 $1=env.seed.memberAId, $3=memberAId 의 멤버십 번호로 SUSPENDED 시도 → `/회사 대표의 멤버십은 바꿀 수 없습니다/`. memberAId 멤버십 status 'ACTIVE' 단언. 시험 끝에 넣은 권한 행을 adminClient 로 지운다(다른 시험 오염 금지).
- `M3 자기 자신의 멤버십은 바꿀 수 없다` — 행위자 env.seed.userAId, $1=env.seed.memberAId, $3=memberAId 멤버십 번호 → `/자기 자신의 멤버십은 바꿀 수 없습니다/`. status 'ACTIVE' 단언.
- `M4 멤버십 번호 없이 UPDATE 하면 거부한다` — 행위자 userAId, $1=env.readOnlyMemberId, $3=NULL → `/멤버십 번호가 필요합니다/`. readOnlyMemberId 멤버십 status 'ACTIVE' 단언.
- `M5 다른 회사 멤버십 번호는 거부한다` — 행위자 userAId(회사 A 컨텍스트), $1=env.seed.memberBId, $2=companyAId, $3=memberBId 의 멤버십 번호(회사 B) → `rejects.toThrow(/멤버십을 찾을 수 없습니다/)` — memberBId 는 회사 B 의 대표라 회사 A 기준 대표 검사(company_id = p_company_id)에는 걸리지 않는다. memberBId 멤버십 status 'ACTIVE' 단언.
- `M6 대표가 직원의 맞는 멤버십을 정지하면 성공하고 그 번호를 돌려준다` — 행위자 userAId, $1=env.readOnlyMemberId, $3=readOnlyMemberId 의 멤버십 번호, 'SUSPENDED' → 반환값(컬럼 manage_membership)이 그 멤버십 번호와 같다. 같은 트랜잭션 안에서 appClient 로 `SELECT status FROM app.membership WHERE id = $1` 가 'SUSPENDED'. (withActorTx 가 끝에 되돌리므로 다른 시험에 영향 없음.)

### §2 db/migrations/0071_manage_membership_guards.sql (새 파일)

첫 줄 주석: `-- PGR113: 멤버십 변경 함수 안전장치 — UPDATE 는 회원 번호까지 일치해야 하고, 자기 자신·회사 대표 멤버십은 바꿀 수 없으며, 없는 행은 오류. CREATE 분기와 권한 관문은 0002 그대로.`

그 다음 db/migrations/0002_hardening.sql:73 의 `create or replace function app.manage_membership(` 부터 그 함수의 `end; $$;` 까지를 글자 그대로 복사하고, `elsif p_action = 'UPDATE' then` 분기만 아래로 바꾼다(관문 `if not app.can(... 'manage' ...) and not ... 'admin' ... and not ... '*' ...` 세 줄과 CREATE 분기는 한 글자도 바꾸지 않는다).
```sql
  elsif p_action = 'UPDATE' then
    if p_membership_id is null then
      raise exception '멤버십 번호가 필요합니다 (member: %)', p_member_id;
    end if;
    if p_member_id = v_cur_actor then
      raise exception '자기 자신의 멤버십은 바꿀 수 없습니다 (member: %)', p_member_id;
    end if;
    if exists (
      select 1 from app.permission_grant
      where company_id = p_company_id and member_id = p_member_id
        and action = '*' and resource_type = '*' and cancelled_at is null
    ) then
      raise exception '회사 대표의 멤버십은 바꿀 수 없습니다 (member: %)', p_member_id;
    end if;
    update app.membership
    set status = p_status,
        valid_to = p_valid_to,
        org_unit_id = coalesce(p_org_unit_id, org_unit_id),
        updated_at = clock_timestamp()
    where id = p_membership_id and company_id = p_company_id and member_id = p_member_id;
    if not found then
      raise exception '멤버십을 찾을 수 없습니다 (membership: %, member: %)', p_membership_id, p_member_id;
    end if;
    return p_membership_id;
```
함수 뒤에 0002_hardening.sql:20 과 같은 줄을 둔다:
`grant execute on function app.manage_membership(text, uuid, uuid, uuid, text, date, date, uuid) to cobil_app;`

### §3 (묶음) 송장 추적 사용량 주소
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts:27` 의 `'/api/v2/usage/monthly'` 를 `'/api/usage/monthly'` 로 바꾼다(그 줄의 나머지는 그대로).
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts:26·132·143` 의 `'/api/v2/usage/monthly'` 세 곳을 `'/api/usage/monthly'` 로 바꾼다. 다른 줄은 바꾸지 않는다.

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add db/migrations/0071_manage_membership_guards.sql tests/pg/pgr113_manage_membership_guards.test.ts "src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts" "src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts"`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 verify 출력 마지막 20줄, pg 시험 파일별 통과 수, 0002 와 0071 함수 본문의 차이(UPDATE 분기 말고 다른 줄이 같다는 것)를 `diff` 결과로 적는다.

## 허용
- 새 파일 2개 작성, §3 의 문자열 4곳 바꿈, REPORT.md 작성.
- 운영 DB 적용은 이 계약 범위가 아니다 — 파일만 만든다.

## 금지
- db/migrations/0001~0070 의 기존 파일 수정 금지(이미 배포된 마이그레이션은 고치지 않는다). 새 0071 만.
- 권한 관문(app.can 세 줄)·CREATE 분기 변경 금지. security definer·search_path 줄 변경 금지.
- tests/pg/pgr106_member_access.test.ts·tests/pg/permissions.test.ts·tests/pg/pgr110_manage_permission_guards.test.ts 수정 금지. 기존 단언 삭제·완화·skip 금지.
- src/server/members/access.ts:30 과 라우트 수정 금지(TS 쪽 검사는 그대로 둔다).
- 0002_hardening.sql:73 의 원본 함수를 고치지 마라 — 0071 에 새로 정의한다.
- runTrackingRefresh.ts:47 부근 사용량 실패 분기(confirmChargeToast(null, ...))를 지우거나 바꾸지 마라.
- 운영 DB·Supabase 에 마이그레이션 적용 금지. --no-verify 금지. owns 밖 파일 수정 금지.
